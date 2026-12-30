// src/renderer/src/store/slices/deviceSlice.ts
import { createAsyncThunk, createSelector, createSlice, PayloadAction } from "@reduxjs/toolkit";
import { switchBotApi, SwitchBotError, CommandResponseBody } from "../../../../api/apiClient";
import { AnyDevice, DeviceListResponseBody, DeviceStatusResponseBody } from "../../../../api/types";
import type { CommandType } from "../../constants/commandConstants";
import { RootState } from "../store";
import { isMockMode } from "../../../../appMode";
import { sessionChanged, sessionRefreshed } from "../session";
import { supportsDeviceStatus } from "../../deviceDefinitions";
import { getPollTargets } from "../../devicePolling";

const MAX_CONCURRENT_STATUS_REQUESTS = 3;
const INITIAL_BACKOFF_MS = 30_000;
export const API_RATE_LIMIT_ERROR = "API rate limit reached";

export interface DeviceStatusMetadata {
  lastFetched: number | null;
  completedPollId?: string | null;
  deferredCommandId?: string;
  lastError: string | null;
}

interface DeviceState {
  devices: AnyDevice[];
  error: string | null;
  deviceStatuses: Record<string, DeviceStatusResponseBody | undefined>;
  deviceStatusMetadata: Record<string, DeviceStatusMetadata | undefined>;
  statusRequestIds: Record<string, string | undefined>;
  sessionGeneration: number;
  deviceListRevision: number;
  appliedListRevision: number;
  deviceListRequestId: string | null;
  pollRequestId: string | null;
  pollingRetryAt: number;
  pollRateLimitAttempts: number;
  deviceOrder: string[];
  commandErrorByDevice: Record<string, string | undefined>;
  commandSendingByDevice: Record<string, number>;
  commandRequestGenerations: Record<string, number | undefined>;
}

const initialState: DeviceState = {
  devices: [],
  error: null,
  deviceStatuses: {},
  deviceStatusMetadata: {},
  statusRequestIds: {},
  sessionGeneration: 0,
  deviceListRevision: 0,
  appliedListRevision: 0,
  deviceListRequestId: null,
  pollRequestId: null,
  pollingRetryAt: 0,
  pollRateLimitAttempts: 0,
  deviceOrder: [],
  commandErrorByDevice: {},
  commandSendingByDevice: {},
  commandRequestGenerations: {},
};

function normalizeDeviceList({ deviceList, infraredRemoteList }: DeviceListResponseBody): AnyDevice[] {
  return [
    ...deviceList.map(device => ({ ...device, deviceType: device.deviceType || "" })),
    ...infraredRemoteList.map(remote => ({
      ...remote,
      deviceType: remote.deviceType || remote.remoteType || "",
      enableCloudService: true,
      isInfraredRemote: true as const,
    })),
  ];
}

function beginStatus(state: DeviceState, deviceId: string, requestId: string) {
  state.statusRequestIds[deviceId] = requestId;
  state.deviceStatusMetadata[deviceId] = {
    deferredCommandId: state.deviceStatusMetadata[deviceId]?.deferredCommandId,
    lastFetched: state.deviceStatusMetadata[deviceId]?.lastFetched ?? null,
    // A retry still displays the cached reading until a fresh response arrives.
    lastError: state.deviceStatuses[deviceId] ? state.deviceStatusMetadata[deviceId]?.lastError ?? null : null,
  };
}

interface StatusResult {
  deviceId: string;
  status?: DeviceStatusResponseBody;
  error?: string;
  rateLimited?: boolean;
}

interface PolledRequest {
  pollId: string;
  requestId: string;
}

function finishStatus(state: DeviceState, requestId: string, sessionGeneration: number, result: StatusResult) {
  const { deviceId, status, error } = result;
  if (sessionGeneration !== state.sessionGeneration || state.statusRequestIds[deviceId] !== requestId) return;
  delete state.statusRequestIds[deviceId];
  if (status) {
    if (!state.pollRequestId && Date.now() >= state.pollingRetryAt) state.pollRateLimitAttempts = 0;
    state.deviceStatuses[deviceId] = status;
    state.deviceStatusMetadata[deviceId] = { lastFetched: Date.now(), lastError: null, completedPollId: state.pollRequestId };
  } else if (error) {
    state.deviceStatusMetadata[deviceId] = {
      deferredCommandId: state.deviceStatusMetadata[deviceId]?.deferredCommandId,
      lastFetched: state.deviceStatusMetadata[deviceId]?.lastFetched ?? null,
      lastError: error,
      completedPollId: state.pollRequestId,
    };
  }
}

function clearStatus(state: DeviceState, id: string) {
  delete state.deviceStatuses[id];
  delete state.deviceStatusMetadata[id];
  delete state.statusRequestIds[id];
}

function applyDeviceList(state: DeviceState, devices: AnyDevice[]) {
  state.devices = devices;
  state.error = null;
  // An omitted device may return during the same poll. Only explicit disablement invalidates its data.
  for (const device of devices) {
    if (!("enableCloudService" in device) || device.enableCloudService !== false) continue;
    clearStatus(state, device.deviceId);
  }
}

function finishPoll(state: DeviceState, requestId: string) {
  state.pollRequestId = null;
  // A rate limit can leave queued devices unfinished. Keep newer manual requests.
  for (const [deviceId, owner] of Object.entries(state.statusRequestIds)) {
    if (owner?.startsWith(`${requestId}:`)) delete state.statusRequestIds[deviceId];
  }
}

function applyRateLimitWait(state: DeviceState) {
  if (state.pollingRetryAt > Date.now()) return;
  state.pollRateLimitAttempts = Math.min(6, state.pollRateLimitAttempts + 1);
  const backoffMs = Math.min(15 * 60_000, INITIAL_BACKOFF_MS * 2 ** (state.pollRateLimitAttempts - 1));
  state.pollingRetryAt = Date.now() + backoffMs;
}

const DEVICE_ORDER_STORAGE_KEY = "deviceOrder";

const persistDeviceOrder = (order: string[]) => {
  void window.electronStore
    .set(DEVICE_ORDER_STORAGE_KEY, order)
    .then((result) => {
      if (result && !result.success) {
        console.error("Failed to persist device order:", result.error || "Unknown error");
      }
    })
    .catch((error) => {
      console.error("Failed to persist device order:", error);
    });
};

export const loadDeviceOrder = createAsyncThunk("devices/loadDeviceOrder", async () => {
  try {
    const stored = await window.electronStore.get(DEVICE_ORDER_STORAGE_KEY);
    if (Array.isArray(stored)) {
      return stored.filter((value): value is string => typeof value === "string");
    }
  } catch (error) {
    console.error("Failed to load device order from store:", error);
  }
  return [];
});

export const fetchDevices = createAsyncThunk(
  "devices/fetchDevices",
  async (_, { getState, rejectWithValue }) => {
    const { settings, devices } = getState() as RootState;
    if (!isMockMode && !settings.isTokenValidated) {
      return rejectWithValue("API credentials are not set or not validated.");
    }
    try {
      const list = await switchBotApi.getDevices();
      return { devices: normalizeDeviceList(list), sessionGeneration: devices.sessionGeneration };
    } catch (error: any) {
      return rejectWithValue(error?.message || "Failed to fetch devices");
    }
  }
);

export const fetchDeviceStatus = createAsyncThunk(
  "devices/fetchDeviceStatus",
  async (deviceId: string, { getState, rejectWithValue }) => {
    const { sessionGeneration } = (getState() as RootState).devices;
    try {
      const response: DeviceStatusResponseBody = await switchBotApi.getDeviceStatus(deviceId);
      return { deviceId, status: response, sessionGeneration };
    } catch (error: any) {
      const rateLimited = error instanceof SwitchBotError && error.status === 429;
      return rejectWithValue({
        deviceId,
        error: rateLimited ? API_RATE_LIMIT_ERROR : error?.message || "Failed to fetch device status",
        rateLimited,
        sessionGeneration,
      });
    }
  },
  {
    condition: (deviceId, { getState }) => {
      const { devices, settings } = getState() as RootState;
      const device = devices.devices.find((entry) => entry.deviceId === deviceId);
      return !!device && supportsDeviceStatus(device.deviceType, (device as any).isInfraredRemote) &&
        (device as any).enableCloudService !== false && (isMockMode || settings.isTokenValidated);
    },
  }
);

export const sendDeviceCommand = createAsyncThunk(
  "devices/sendCommand",
  async (
    payload: { deviceId: string; command: string; parameter?: any; commandType?: CommandType },
    { getState, dispatch, rejectWithValue, requestId }
  ) => {
    const { deviceId, command, parameter, commandType } = payload;
    const { settings, devices } = getState() as RootState;
    const sessionGeneration = devices.sessionGeneration;
    if (!isMockMode) {
      if (!settings.isTokenValidated) {
        return rejectWithValue("API credentials are not set or not validated.");
      }
    }
    try {
      const response: CommandResponseBody = await switchBotApi.sendCommand(deviceId, command, parameter, commandType);
      const latestDevices = (getState() as RootState).devices;
      const target = latestDevices.devices.find((d) => d.deviceId === deviceId);
      if (latestDevices.sessionGeneration === sessionGeneration && !target) {
        dispatch(invalidateDeviceStatus({ deviceId, sessionGeneration }));
      } else if (latestDevices.sessionGeneration === sessionGeneration && target &&
          supportsDeviceStatus(target.deviceType, (target as any).isInfraredRemote) && (target as any).enableCloudService !== false) {
        dispatch(prepareCommandRefresh({ deviceId, sessionGeneration, requestId }));
        const refresh = () => {
          const current = (getState() as RootState).devices;
          if (current.deviceStatusMetadata[deviceId]?.deferredCommandId !== requestId) return;
          const remaining = current.pollingRetryAt - Date.now();
          if (remaining > 0) window.setTimeout(refresh, remaining);
          // A manual read may still be in flight at the deadline. Only a success cancels this retry.
          else if (current.statusRequestIds[deviceId]) window.setTimeout(refresh, 500);
          else dispatch(fetchDeviceStatus(deviceId));
        };
        if (Date.now() < latestDevices.pollingRetryAt) refresh();
        else {
          // The read immediately after a command can itself be the first 429.
          void dispatch(fetchDeviceStatus(deviceId)).then(action => {
            if (fetchDeviceStatus.rejected.match(action) && Date.now() < (getState() as RootState).devices.pollingRetryAt) {
              refresh();
            }
          });
        }
      }
      return { deviceId, command, response };
    } catch (error: any) {
      return rejectWithValue({ deviceId, command, error: error?.message || `Failed to send command ${command}` });
    }
  }
);

export const pollAllDeviceStatuses = createAsyncThunk(
  "devices/pollAllDeviceStatuses",
  async (_, { getState, rejectWithValue, dispatch, requestId }) => {
    const state = getState() as RootState;
    const { settings, devices: deviceState } = state;
    const sessionGeneration = deviceState.sessionGeneration;
    if (!isMockMode) {
      if (!settings.isTokenValidated) {
        return rejectWithValue("API credentials not set or validated for polling.");
      }
    }
    if (!deviceState.devices || deviceState.devices.length === 0) {
      return rejectWithValue("No devices to poll.");
    }
    // A detail retry may still be in flight. Keep one worker even when manual requests
    // occupy all slots so the remaining targets are never dropped.
    const active = Object.keys(deviceState.statusRequestIds).length;
    const workers = Math.max(1, MAX_CONCURRENT_STATUS_REQUESTS - active);
    let targets = selectPollTargets(state);
    let nextIndex = 0;
    let sequence = 0;
    const worker = async () => {
      while (true) {
        const latest = getState() as RootState;
        const current = latest.devices;
        if (current.pollRequestId !== requestId || current.pollingRetryAt) return;

        // A list refresh may add or remove devices while other workers are awaiting replies.
        const updatedTargets = selectPollTargets(latest);
        if (updatedTargets !== targets) {
          targets = updatedTargets;
          nextIndex = 0;
        }
        const device = targets[nextIndex++];
        if (!device) return;
        const { deviceId } = device;
        // This also covers a manual refresh while the device was queued.
        if (current.statusRequestIds[deviceId] ||
            current.deviceStatusMetadata[deviceId]?.completedPollId === requestId) continue;

        // Disabling and re-enabling cloud access can restart a device within this poll.
        const request = { pollId: requestId, requestId: `${requestId}:${++sequence}` };
        dispatch(beginPolledStatusRequest({ ...request, deviceId }));
        try {
          const status = await switchBotApi.getDeviceStatus(deviceId);
          dispatch(completePolledStatusRequest({ ...request, sessionGeneration, result: { deviceId, status } }));
        } catch (error: any) {
          const limited = error instanceof SwitchBotError && error.status === 429;
          const result = {
            deviceId,
            error: limited ? API_RATE_LIMIT_ERROR : error?.message || "Polling failed",
            rateLimited: limited,
          };
          dispatch(completePolledStatusRequest({ ...request, sessionGeneration, result }));
        }
      }
    };
    // A list refresh can land after the last worker exits, before Promise.all resumes.
    // Check the targets and close the batch in the same turn.
    while (true) {
      await Promise.all(
        Array.from({ length: Math.min(workers, targets.length) }, () => worker())
      );
      const latest = getState() as RootState;
      if (latest.devices.pollRequestId !== requestId) return;
      if (latest.devices.pollingRetryAt || selectPollTargets(latest) === targets) break;
      targets = selectPollTargets(latest);
      nextIndex = 0;
    }
    dispatch(endStatusPoll(requestId));
  },
  {
    condition: (_, { getState }) => {
      const { pollRequestId, pollingRetryAt } = (getState() as RootState).devices;
      return pollRequestId === null && Date.now() >= pollingRetryAt;
    },
  }
);

export const deviceSlice = createSlice({
  name: "devices",
  initialState,
  reducers: {
    invalidateDeviceStatus: (
      state,
      action: PayloadAction<{ deviceId: string; sessionGeneration: number }>
    ) => {
      const { deviceId, sessionGeneration } = action.payload;
      if (state.sessionGeneration !== sessionGeneration) return;
      clearStatus(state, deviceId);
    },
    prepareCommandRefresh: (
      state,
      action: PayloadAction<{ deviceId: string; sessionGeneration: number; requestId: string }>
    ) => {
      const { deviceId, sessionGeneration } = action.payload;
      if (state.sessionGeneration !== sessionGeneration) return;
      // An in-flight read started before the command can no longer confirm its result.
      delete state.statusRequestIds[deviceId];
      const previous = state.deviceStatusMetadata[deviceId];
      state.deviceStatusMetadata[deviceId] = {
        ...previous,
        deferredCommandId: action.payload.requestId,
        lastFetched: previous?.lastFetched ?? null,
        lastError: Date.now() < state.pollingRetryAt ? API_RATE_LIMIT_ERROR : previous?.lastError ?? null,
      };
    },
    beginPolledStatusRequest: (state, { payload }: PayloadAction<PolledRequest & { deviceId: string }>) => {
      if (state.pollRequestId === payload.pollId) beginStatus(state, payload.deviceId, payload.requestId);
    },
    completePolledStatusRequest: (
      state,
      action: PayloadAction<PolledRequest & { sessionGeneration: number; result: StatusResult }>
    ) => {
      const { pollId, requestId, sessionGeneration, result } = action.payload;
      if (state.pollRequestId !== pollId || state.sessionGeneration !== sessionGeneration) return;
      // A 429 limits the whole client, even if this device has since been refreshed.
      if (result.rateLimited) applyRateLimitWait(state);
      finishStatus(state, requestId, sessionGeneration, result);
    },
    endStatusPoll: (state, { payload: requestId }: PayloadAction<string>) => {
      if (state.pollRequestId !== requestId) return;
      if (state.pollingRetryAt) {
        for (const { deviceId } of getPollTargets(state.devices)) {
          const previous = state.deviceStatusMetadata[deviceId];
          if (state.statusRequestIds[deviceId] || previous?.completedPollId === requestId) continue;
          state.deviceStatusMetadata[deviceId] = {
            deferredCommandId: previous?.deferredCommandId,
            lastFetched: previous?.lastFetched ?? null,
            lastError: API_RATE_LIMIT_ERROR,
          };
        }
      } else {
        state.pollRateLimitAttempts = 0;
      }
      finishPoll(state, requestId);
    },
    setError: (state, action: PayloadAction<string | null>) => {
      state.error = action.payload;
    },
    clearDeviceCommandError: (state, action: PayloadAction<string>) => {
      delete state.commandErrorByDevice[action.payload];
    },
    setDeviceOrder: (state, action: PayloadAction<string[]>) => {
      const nextOrder = [...action.payload];
      state.deviceOrder = nextOrder;
      persistDeviceOrder(nextOrder);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(sessionChanged, (state, action) => ({
        ...initialState,
        sessionGeneration: state.sessionGeneration + 1,
        deviceListRevision: state.deviceListRevision + 1,
        appliedListRevision: state.deviceListRevision + 1,
        devices: action.payload ? normalizeDeviceList(action.payload) : [],
        deviceOrder: state.deviceOrder,
      }))
      .addCase(sessionRefreshed, (state, action) => {
        const revision = action.payload.deviceListRevision;
        // A newer ordinary request may have failed. Prefer its list only if it actually succeeded.
        if (revision < state.appliedListRevision) return;
        applyDeviceList(state, normalizeDeviceList(action.payload));
        state.appliedListRevision = revision;
        if (revision === state.deviceListRevision) state.deviceListRequestId = null;
      })
      .addCase(fetchDevices.pending, (state, action) => {
        state.error = null;
        state.deviceListRevision += 1;
        state.deviceListRequestId = action.meta.requestId;
      })
      .addCase(
        fetchDevices.fulfilled,
        (state, action) => {
          if (action.payload.sessionGeneration !== state.sessionGeneration || state.deviceListRequestId !== action.meta.requestId) return;
          applyDeviceList(state, action.payload.devices);
          state.appliedListRevision = state.deviceListRevision;
          state.deviceListRequestId = null;
        }
      )
      .addCase(fetchDevices.rejected, (state, action) => {
        if (state.deviceListRequestId !== action.meta.requestId) return;
        state.error = action.payload as string;
        state.deviceListRequestId = null;
      });

    builder
      .addCase(fetchDeviceStatus.pending, (state, action) => {
        beginStatus(state, action.meta.arg, action.meta.requestId);
      })
      .addCase(fetchDeviceStatus.fulfilled, (state, action) => {
        finishStatus(state, action.meta.requestId, action.payload.sessionGeneration, action.payload);
      })
      .addCase(fetchDeviceStatus.rejected, (state, action) => {
        const { requestId, arg: deviceId } = action.meta;
        const payload = action.payload as { deviceId: string; error: string; rateLimited?: boolean; sessionGeneration: number } | undefined;
        if (payload) {
          if (payload.rateLimited && payload.sessionGeneration === state.sessionGeneration) {
            applyRateLimitWait(state);
            // A user retry near the end of a wait still needs a full cooldown after another 429.
            state.pollingRetryAt = Math.max(state.pollingRetryAt, Date.now() + INITIAL_BACKOFF_MS);
          }
          finishStatus(state, requestId, payload.sessionGeneration, payload);
        }
        else if (state.statusRequestIds[deviceId] === requestId) delete state.statusRequestIds[deviceId];
      });

    builder
      .addCase(sendDeviceCommand.pending, (state, action) => {
        const deviceId = action.meta.arg.deviceId;
        state.commandRequestGenerations[action.meta.requestId] = state.sessionGeneration;
        delete state.commandErrorByDevice[deviceId];
        state.commandSendingByDevice[deviceId] = (state.commandSendingByDevice[deviceId] ?? 0) + 1;
      });

    builder
      .addCase(pollAllDeviceStatuses.pending, (state, action) => {
        state.pollRequestId = action.meta.requestId;
        state.pollingRetryAt = 0;
      })
      .addCase(pollAllDeviceStatuses.rejected, (state, action) => {
        if (state.pollRequestId === action.meta.requestId) finishPoll(state, action.meta.requestId);
      })
      .addCase(loadDeviceOrder.fulfilled, (state, action) => {
        state.deviceOrder = action.payload;
      })
      .addMatcher(sendDeviceCommand.settled, (state, action) => {
        const { requestId, arg: { deviceId } } = action.meta;
        if (state.commandRequestGenerations[requestId] !== state.sessionGeneration) return;
        delete state.commandRequestGenerations[requestId];
        state.commandSendingByDevice[deviceId] -= 1;
        if (state.commandSendingByDevice[deviceId] === 0) delete state.commandSendingByDevice[deviceId];
        if (sendDeviceCommand.rejected.match(action)) {
          const payload = action.payload as { error?: string } | string | undefined;
          state.commandErrorByDevice[deviceId] = typeof payload === "string"
            ? payload : payload?.error || action.error.message || "Failed to send command";
        }
      });
  },
});

export const {
  setError,
  clearDeviceCommandError,
  setDeviceOrder,
  beginPolledStatusRequest,
  completePolledStatusRequest,
  endStatusPoll,
  prepareCommandRefresh,
  invalidateDeviceStatus,
} = deviceSlice.actions;
export const selectAllDevices = (state: RootState) => state.devices.devices;
export const selectPollTargets = createSelector([selectAllDevices], getPollTargets);
export const selectPollingDeviceCount = (state: RootState) => selectPollTargets(state).length;
export const selectDeviceByIdFromList = (state: RootState, deviceId: string) =>
  state.devices.devices.find((device) => device.deviceId === deviceId);
export const selectDevicesLoading = (state: RootState) => state.devices.deviceListRequestId !== null;
export const selectDevicesError = (state: RootState) => state.devices.error;
export const selectCommandErrorForDevice = (state: RootState, deviceId: string) =>
  state.devices.commandErrorByDevice[deviceId] || null;
export const selectIsCommandSendingForDevice = (state: RootState, deviceId: string) =>
  !!state.devices.commandSendingByDevice[deviceId];
export const selectDeviceStatusById = (state: RootState, deviceId: string) => state.devices.deviceStatuses[deviceId];
export const selectDeviceStatusMetadataById = (state: RootState, deviceId: string) => state.devices.deviceStatusMetadata[deviceId];
export const selectDeviceOrder = (state: RootState) => state.devices.deviceOrder;

export default deviceSlice.reducer;
