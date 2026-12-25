// src/renderer/src/store/slices/deviceSlice.ts
import { createAsyncThunk, createSlice, PayloadAction } from "@reduxjs/toolkit";
import { switchBotApi, SwitchBotError, CommandResponseBody } from "../../../../api/apiClient";
import { AnyDevice, DeviceListResponseBody, DeviceStatusResponseBody, InfraredRemote } from "../../../../api/types";
import type { CommandType } from "../../constants/commandConstants";
import { RootState } from "../store";
import { isMockMode } from "../../../../appMode";
import { sessionChanged } from "../session";
import { supportsDeviceStatus } from "../../deviceDefinitions";
import { getPollTargets } from "../../devicePolling";

const MAX_CONCURRENT_STATUS_REQUESTS = 3;

export interface DeviceStatusMetadata {
  lastFetched: number | null;
  lastError: string | null;
}

export interface DeviceListState {
  devices: AnyDevice[];
  remoteDevices: InfraredRemote[];
  isLoading: boolean;
  error: string | null;
  lastFetched: number | null;
  deviceStatuses: Record<string, DeviceStatusResponseBody | undefined>;
  deviceStatusMetadata: Record<string, DeviceStatusMetadata | undefined>;
  statusRequestIds: Record<string, string | undefined>;
  sessionGeneration: number;
  deviceListRequestId: string | null;
  pollRequestId: string | null;
  pollingRetryAt: number;
  pollRateLimitAttempts: number;
}

export interface SelectedDeviceStatusState {
  status: DeviceStatusResponseBody | null;
  isLoading: boolean;
  error: string | null;
  lastFetchedStatus: number | null;
  deviceId: string | null;
}

export interface CombinedDeviceState extends DeviceListState {
  deviceOrder: string[];
  deviceOrderLoaded: boolean;
  selectedDevice: SelectedDeviceStatusState;
  commandSending: boolean;
  commandError: string | null;
  isPollingStatus: boolean;
  commandErrorByDevice: Record<string, string | undefined>;
  commandSendingByDevice: Record<string, number>;
  commandRequestGenerations: Record<string, number | undefined>;
}

const initialState: CombinedDeviceState = {
  devices: [],
  remoteDevices: [],
  isLoading: false,
  error: null,
  lastFetched: null,
  deviceStatuses: {},
  deviceStatusMetadata: {},
  statusRequestIds: {},
  sessionGeneration: 0,
  deviceListRequestId: null,
  pollRequestId: null,
  pollingRetryAt: 0,
  pollRateLimitAttempts: 0,
  deviceOrder: [],
  deviceOrderLoaded: false,
  selectedDevice: {
    status: null,
    isLoading: false,
    error: null,
    lastFetchedStatus: null,
    deviceId: null,
  },
  commandSending: false,
  commandError: null,
  isPollingStatus: false,
  commandErrorByDevice: {},
  commandSendingByDevice: {},
  commandRequestGenerations: {},
};

const recomputeCommandSendingFlag = (state: CombinedDeviceState) => {
  state.commandSending = Object.values(state.commandSendingByDevice).some((count) => count > 0);
};

const incrementCommandCounter = (state: CombinedDeviceState, deviceId: string) => {
  state.commandSendingByDevice[deviceId] = (state.commandSendingByDevice[deviceId] || 0) + 1;
  recomputeCommandSendingFlag(state);
};

const decrementCommandCounter = (state: CombinedDeviceState, deviceId: string | undefined) => {
  if (!deviceId) {
    recomputeCommandSendingFlag(state);
    return;
  }
  if (state.commandSendingByDevice[deviceId]) {
    state.commandSendingByDevice[deviceId] = Math.max(0, state.commandSendingByDevice[deviceId] - 1);
    if (state.commandSendingByDevice[deviceId] === 0) {
      delete state.commandSendingByDevice[deviceId];
    }
  }
  recomputeCommandSendingFlag(state);
};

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
  async (_, { getState, dispatch, rejectWithValue }) => {
    const { settings } = getState() as RootState;
    const { sessionGeneration } = (getState() as RootState).devices;
    if (!isMockMode) {
      if (!settings.isTokenValidated) {
        dispatch(setError("API credentials are not set or not validated. Please check settings."));
        return rejectWithValue("API credentials are not set or not validated.");
      }
    }

    try {
      const response: DeviceListResponseBody = await switchBotApi.getDevices();
      const physicalDevices = (response.deviceList || []).map((device) => ({
        ...device,
        deviceType: device.deviceType || "",
      }));
      const infraredRemoteList = (response.infraredRemoteList || []).map((remote) => ({
        ...remote,
        deviceType: remote.deviceType || remote.remoteType || "",
        enableCloudService: true,
        isInfraredRemote: true as const,
      }));
      return { devices: [...physicalDevices, ...infraredRemoteList], remoteDevices: infraredRemoteList, sessionGeneration };
    } catch (error: any) {
      return rejectWithValue(error.message || "Failed to fetch devices");
    }
  }
);

export const fetchDeviceStatus = createAsyncThunk(
  "devices/fetchDeviceStatus",
  async (deviceId: string, { getState, dispatch, rejectWithValue }) => {
    const { settings, devices } = getState() as RootState;
    const sessionGeneration = devices.sessionGeneration;
    if (!isMockMode) {
      if (!settings.isTokenValidated) {
        return rejectWithValue({ deviceId, error: "API credentials are not set or not validated.", sessionGeneration });
      }
    }
    try {
      const response: DeviceStatusResponseBody = await switchBotApi.getDeviceStatus(deviceId);
      return { deviceId, status: response, sessionGeneration };
    } catch (error: any) {
      return rejectWithValue({ deviceId, error: error.message || "Failed to fetch device status", sessionGeneration });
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
    { getState, dispatch, rejectWithValue }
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
      if (latestDevices.sessionGeneration === sessionGeneration && target && !(target as any).isInfraredRemote) {
        dispatch(fetchDeviceStatus(deviceId));
      }
      return { deviceId, command, response };
    } catch (error: any) {
      return rejectWithValue({ deviceId, command, error: error.message || `Failed to send command ${command}` });
    }
  }
);

export const pollAllDeviceStatuses = createAsyncThunk(
  "devices/pollAllDeviceStatuses",
  async (_, { getState, rejectWithValue, dispatch, requestId }) => {
    const { settings, devices: deviceState } = getState() as RootState;
    const sessionGeneration = deviceState.sessionGeneration;
    if (!isMockMode) {
      if (!settings.isTokenValidated) {
        return rejectWithValue("API credentials not set or validated for polling.");
      }
    }
    if (!deviceState.devices || deviceState.devices.length === 0) {
      return rejectWithValue("No devices to poll.");
    }
    const targets = getPollTargets(deviceState.devices);
    dispatch(beginPolledStatusRequest({ requestId, deviceIds: targets.map((device) => device.deviceId) }));
    let rateLimited = false;
    let nextIndex = 0;
    const worker = async () => {
      while (!rateLimited && nextIndex < targets.length) {
        const currentState = (getState() as RootState).devices;
        if (currentState.sessionGeneration !== sessionGeneration || currentState.pollRequestId !== requestId) return;
        const device = targets[nextIndex++];
        try {
          const status = await switchBotApi.getDeviceStatus(device.deviceId);
          const result = { deviceId: device.deviceId, status };
          dispatch(completePolledStatusRequest({ requestId, sessionGeneration, result }));
        } catch (error: any) {
          if (error instanceof SwitchBotError && error.status === 429) rateLimited = true;
          const result = { deviceId: device.deviceId, error: error.message || "Polling failed" };
          dispatch(completePolledStatusRequest({ requestId, sessionGeneration, result }));
        }
      }
    };
    await Promise.all(
      Array.from({ length: Math.min(MAX_CONCURRENT_STATUS_REQUESTS, targets.length) }, () => worker())
    );

    return { sessionGeneration, rateLimited };
  },
  {
    condition: (_, { getState }) => {
      const { isPollingStatus, pollingRetryAt } = (getState() as RootState).devices;
      return !isPollingStatus && Date.now() >= pollingRetryAt;
    },
  }
);

export const deviceSlice = createSlice({
  name: "devices",
  initialState,
  reducers: {
    setSelectedDeviceId: (state, action: PayloadAction<string | null>) => {
      const deviceId = action.payload;
      state.selectedDevice = {
        status: deviceId ? state.deviceStatuses[deviceId] || null : null,
        isLoading: !!(deviceId && state.statusRequestIds[deviceId]),
        error: deviceId ? state.deviceStatusMetadata[deviceId]?.lastError || null : null,
        lastFetchedStatus: deviceId ? state.deviceStatusMetadata[deviceId]?.lastFetched || null : null,
        deviceId,
      };
    },
    beginPolledStatusRequest: (state, action: PayloadAction<{ requestId: string; deviceIds: string[] }>) => {
      if (state.pollRequestId !== action.payload.requestId) return;
      action.payload.deviceIds.forEach((deviceId) => {
        state.statusRequestIds[deviceId] = action.payload.requestId;
        const current = state.deviceStatusMetadata[deviceId] || { lastFetched: null, lastError: null };
        state.deviceStatusMetadata[deviceId] = { ...current, lastError: null };
      });
    },
    completePolledStatusRequest: (
      state,
      action: PayloadAction<{
        requestId: string;
        sessionGeneration: number;
        result: { deviceId: string; status?: DeviceStatusResponseBody; error?: string };
      }>
    ) => {
      const { requestId, sessionGeneration, result } = action.payload;
      if (sessionGeneration !== state.sessionGeneration || state.statusRequestIds[result.deviceId] !== requestId) return;
      delete state.statusRequestIds[result.deviceId];
      if (result.status) {
        const fetchedAt = Date.now();
        state.deviceStatuses[result.deviceId] = result.status;
        state.deviceStatusMetadata[result.deviceId] = { lastFetched: fetchedAt, lastError: null };
        if (state.selectedDevice.deviceId === result.deviceId) {
          state.selectedDevice.status = result.status;
          state.selectedDevice.isLoading = false;
          state.selectedDevice.lastFetchedStatus = fetchedAt;
          state.selectedDevice.error = null;
        }
      } else if (result.error) {
        const previous = state.deviceStatusMetadata[result.deviceId];
        state.deviceStatusMetadata[result.deviceId] = {
          lastFetched: previous?.lastFetched || null,
          lastError: result.error,
        };
        if (state.selectedDevice.deviceId === result.deviceId) {
          state.selectedDevice.isLoading = false;
          state.selectedDevice.error = `Polling failed: ${result.error}`;
        }
      }
    },
    setDevices: (state, action: PayloadAction<AnyDevice[]>) => {
      state.devices = action.payload;
      state.isLoading = false;
      state.error = null;
      state.lastFetched = Date.now();
    },
    setLoading: (state, action: PayloadAction<boolean>) => {
      state.isLoading = action.payload;
    },
    setError: (state, action: PayloadAction<string | null>) => {
      state.error = action.payload;
      state.isLoading = false;
    },
    clearDevices: (state) => {
      state.sessionGeneration += 1;
      state.devices = [];
      state.remoteDevices = [];
      state.lastFetched = null;
      state.error = null;
      state.deviceStatuses = {};
      state.deviceStatusMetadata = {};
      state.statusRequestIds = {};
      state.deviceListRequestId = null;
      state.pollRequestId = null;
      state.pollingRetryAt = 0;
      state.pollRateLimitAttempts = 0;
      state.isPollingStatus = false;
      state.commandRequestGenerations = {};
      state.commandSendingByDevice = {};
      state.commandSending = false;
      state.commandError = null;
      state.commandErrorByDevice = {};
      state.selectedDevice = {
        status: null,
        isLoading: false,
        error: null,
        lastFetchedStatus: null,
        deviceId: null,
      };
    },
    clearSelectedDeviceStatus: (state) => {
      state.selectedDevice = {
        status: null,
        isLoading: false,
        error: null,
        lastFetchedStatus: null,
        deviceId: null,
      };
    },
    setSelectedDeviceError: (state, action: PayloadAction<{ deviceId: string; error: string | null }>) => {
      if (state.selectedDevice.deviceId === action.payload.deviceId || state.selectedDevice.deviceId === null) {
        state.selectedDevice.error = action.payload.error;
        state.selectedDevice.isLoading = false;
      }
    },
    clearCommandError: (state) => {
      state.commandError = null;
      state.commandErrorByDevice = {};
    },
    clearDeviceCommandError: (state, action: PayloadAction<string>) => {
      delete state.commandErrorByDevice[action.payload];
      state.commandError = Object.values(state.commandErrorByDevice).find(Boolean) || null;
    },
    updateDeviceInList: (state, action: PayloadAction<{ deviceId: string; status?: DeviceStatusResponseBody; error?: string }>) => {
      const deviceIndex = state.devices.findIndex((d) => d.deviceId === action.payload.deviceId);
      if (deviceIndex !== -1) {
        if (action.payload.status && state.selectedDevice.deviceId === action.payload.deviceId) {
          state.selectedDevice.status = action.payload.status;
          state.selectedDevice.lastFetchedStatus = Date.now();
          state.selectedDevice.error = null;
        }
      }
    },
    setDeviceOrder: (state, action: PayloadAction<string[]>) => {
      const nextOrder = [...action.payload];
      state.deviceOrder = nextOrder;
      state.deviceOrderLoaded = true;
      persistDeviceOrder(nextOrder);
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(sessionChanged, (state, action) => {
        state.sessionGeneration += 1;
        state.error = null;
        state.isLoading = false;
        state.deviceListRequestId = null;
        state.pollRequestId = null;
        state.pollingRetryAt = 0;
        state.pollRateLimitAttempts = 0;
        state.deviceStatuses = {};
        state.deviceStatusMetadata = {};
        state.statusRequestIds = {};
        state.isPollingStatus = false;
        state.selectedDevice = {
          status: null,
          isLoading: false,
          error: null,
          lastFetchedStatus: null,
          deviceId: null,
        };
        state.commandError = null;
        state.commandErrorByDevice = {};
        state.commandSendingByDevice = {};
        state.commandRequestGenerations = {};
        state.commandSending = false;

        if (action.payload) {
          const physicalDevices = (action.payload.deviceList || []).map((device) => ({
            ...device,
            deviceType: device.deviceType || "",
          }));
          const remoteDevices = (action.payload.infraredRemoteList || []).map((remote) => ({
            ...remote,
            deviceType: remote.deviceType || remote.remoteType || "",
            enableCloudService: true,
            isInfraredRemote: true as const,
          }));
          state.devices = [...physicalDevices, ...remoteDevices];
          state.remoteDevices = remoteDevices;
          state.lastFetched = Date.now();
        } else {
          state.devices = [];
          state.remoteDevices = [];
          state.lastFetched = null;
        }
      })
      .addCase(fetchDevices.pending, (state, action) => {
        state.isLoading = true;
        state.error = null;
        state.deviceListRequestId = action.meta.requestId;
      })
      .addCase(
        fetchDevices.fulfilled,
        (state, action) => {
          if (action.payload.sessionGeneration !== state.sessionGeneration || state.deviceListRequestId !== action.meta.requestId) return;
          state.devices = action.payload.devices;
          state.remoteDevices = action.payload.remoteDevices;
          state.isLoading = false;
          state.lastFetched = Date.now();
          state.deviceListRequestId = null;
        }
      )
      .addCase(fetchDevices.rejected, (state, action) => {
        if (state.deviceListRequestId !== action.meta.requestId) return;
        state.isLoading = false;
        state.error = action.payload as string;
        state.deviceListRequestId = null;
      });

    builder
      .addCase(fetchDeviceStatus.pending, (state, action) => {
        state.statusRequestIds[action.meta.arg] = action.meta.requestId;
        const status = state.deviceStatusMetadata[action.meta.arg] || { lastFetched: null, lastError: null };
        state.deviceStatusMetadata[action.meta.arg] = { ...status, lastError: null };
        if (state.selectedDevice.deviceId === action.meta.arg) {
          state.selectedDevice.isLoading = true;
          state.selectedDevice.error = null;
        }
      })
      .addCase(fetchDeviceStatus.fulfilled, (state, action) => {
        const { deviceId, status, sessionGeneration } = action.payload;
        if (sessionGeneration !== state.sessionGeneration || state.statusRequestIds[deviceId] !== action.meta.requestId) return;
        delete state.statusRequestIds[deviceId];
        const fetchedAt = Date.now();
        state.deviceStatusMetadata[deviceId] = { lastFetched: fetchedAt, lastError: null };
        state.deviceStatuses[deviceId] = status;
        if (state.selectedDevice.deviceId === deviceId) {
          state.selectedDevice.status = status;
          state.selectedDevice.isLoading = false;
          state.selectedDevice.lastFetchedStatus = fetchedAt;
          state.selectedDevice.error = null;
        }
      })
      .addCase(fetchDeviceStatus.rejected, (state, action) => {
        const payload = action.payload as { deviceId: string; error: string; sessionGeneration: number } | undefined;
        if (!payload || payload.sessionGeneration !== state.sessionGeneration || state.statusRequestIds[payload.deviceId] !== action.meta.requestId) return;
        delete state.statusRequestIds[payload.deviceId];
        const previous = state.deviceStatusMetadata[payload.deviceId];
        state.deviceStatusMetadata[payload.deviceId] = {
          lastFetched: previous?.lastFetched || null,
          lastError: payload.error,
        };
        if (state.selectedDevice.deviceId === payload.deviceId) {
          state.selectedDevice.isLoading = false;
          state.selectedDevice.error = payload.error;
        }
      });

    builder
      .addCase(sendDeviceCommand.pending, (state, action) => {
        const deviceId = action.meta.arg.deviceId;
        state.commandRequestGenerations[action.meta.requestId] = state.sessionGeneration;
        state.commandError = null;
        delete state.commandErrorByDevice[deviceId];
        incrementCommandCounter(state, deviceId);
      })
      .addCase(sendDeviceCommand.fulfilled, (state, action) => {
        if (state.commandRequestGenerations[action.meta.requestId] !== state.sessionGeneration) return;
        delete state.commandRequestGenerations[action.meta.requestId];
        const { deviceId, command } = action.payload;
        decrementCommandCounter(state, deviceId);
        console.log(`Command ${command} sent to ${deviceId} successfully.`);
      })
      .addCase(sendDeviceCommand.rejected, (state, action) => {
        if (state.commandRequestGenerations[action.meta.requestId] !== state.sessionGeneration) return;
        delete state.commandRequestGenerations[action.meta.requestId];
        const payload = action.payload as { error?: string; deviceId?: string };
        const deviceIdFromMeta = (action.meta as any)?.arg?.deviceId as string | undefined;
        const deviceId = payload?.deviceId || deviceIdFromMeta;
        decrementCommandCounter(state, deviceId);
        const errorMessage = payload?.error || action.error.message || "Failed to send command";
        state.commandError = errorMessage;
        if (deviceId) {
          state.commandErrorByDevice[deviceId] = errorMessage;
        }
      });

    builder
      .addCase(pollAllDeviceStatuses.pending, (state, action) => {
        state.isPollingStatus = true;
        state.pollRequestId = action.meta.requestId;
      })
      .addCase(
        pollAllDeviceStatuses.fulfilled,
        (state, action) => {
          if (action.payload.sessionGeneration !== state.sessionGeneration || state.pollRequestId !== action.meta.requestId) return;
          state.isPollingStatus = false;
          state.pollRequestId = null;
          if (action.payload.rateLimited) {
            state.pollRateLimitAttempts = Math.min(6, state.pollRateLimitAttempts + 1);
            const backoffMs = Math.min(15 * 60_000, 30_000 * 2 ** (state.pollRateLimitAttempts - 1));
            state.pollingRetryAt = Date.now() + backoffMs;
          } else {
            state.pollRateLimitAttempts = 0;
            state.pollingRetryAt = 0;
          }
          Object.keys(state.statusRequestIds).forEach((deviceId) => {
            if (state.statusRequestIds[deviceId] === action.meta.requestId) delete state.statusRequestIds[deviceId];
          });
        }
      )
      .addCase(pollAllDeviceStatuses.rejected, (state, action) => {
        if (state.pollRequestId === action.meta.requestId) {
          state.isPollingStatus = false;
          state.pollRequestId = null;
          Object.keys(state.statusRequestIds).forEach((deviceId) => {
            if (state.statusRequestIds[deviceId] === action.meta.requestId) delete state.statusRequestIds[deviceId];
          });
        }
        console.error("Polling all device statuses failed:", action.payload);
      });

    builder
      .addCase(loadDeviceOrder.fulfilled, (state, action: PayloadAction<string[]>) => {
        state.deviceOrderLoaded = true;
        state.deviceOrder = action.payload;
      })
      .addCase(loadDeviceOrder.rejected, (state) => {
        state.deviceOrderLoaded = true;
      });
  },
});

export const {
  setDevices,
  setLoading,
  setError,
  clearDevices,
  clearSelectedDeviceStatus,
  setSelectedDeviceError,
  clearCommandError,
  clearDeviceCommandError,
  updateDeviceInList,
  setDeviceOrder,
  setSelectedDeviceId,
  beginPolledStatusRequest,
  completePolledStatusRequest,
} = deviceSlice.actions;
export const selectAllDevices = (state: RootState) => state.devices.devices;
export const selectDeviceByIdFromList = (state: RootState, deviceId: string) =>
  state.devices.devices.find((device) => device.deviceId === deviceId);
export const selectDevicesLoading = (state: RootState) => state.devices.isLoading;
export const selectDevicesError = (state: RootState) => state.devices.error;
export const selectSelectedDeviceStatus = (state: RootState) => state.devices.selectedDevice.status;
export const selectSelectedDeviceIsLoading = (state: RootState) => state.devices.selectedDevice.isLoading;
export const selectSelectedDeviceError = (state: RootState) => state.devices.selectedDevice.error;
export const selectSelectedDeviceId = (state: RootState) => state.devices.selectedDevice.deviceId;
export const selectCommandSending = (state: RootState) => state.devices.commandSending;
export const selectCommandError = (state: RootState) => state.devices.commandError;
export const selectCommandErrorForDevice = (state: RootState, deviceId: string) =>
  state.devices.commandErrorByDevice[deviceId] || null;
export const selectIsCommandSendingForDevice = (state: RootState, deviceId: string) =>
  !!state.devices.commandSendingByDevice[deviceId];
export const selectIsPollingStatus = (state: RootState) => state.devices.isPollingStatus;
export const selectInfraredRemotes = (state: RootState) => state.devices.remoteDevices;
export const selectDeviceStatusMap = (state: RootState) => state.devices.deviceStatuses;
export const selectDeviceStatusById = (state: RootState, deviceId: string) => state.devices.deviceStatuses[deviceId];
export const selectDeviceStatusMetadataById = (state: RootState, deviceId: string) => state.devices.deviceStatusMetadata[deviceId];
export const selectDeviceOrderLoaded = (state: RootState) => state.devices.deviceOrderLoaded;
export const selectDeviceOrder = (state: RootState) => state.devices.deviceOrder;

export default deviceSlice.reducer;
