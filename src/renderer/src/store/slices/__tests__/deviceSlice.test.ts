import { AnyDevice, DeviceStatusResponseBody } from "../../../../../api/types";
import { sessionChanged, sessionRefreshed } from "../../session";
import { configureStore } from "@reduxjs/toolkit";
import deviceReducer, {
  API_RATE_LIMIT_ERROR,
  endStatusPoll,
  beginPolledStatusRequest,
  completePolledStatusRequest,
  fetchDeviceStatus,
  pollAllDeviceStatuses,
  sendDeviceCommand,
  fetchDevices,
  loadDeviceOrder,
} from "../deviceSlice";

const device = (deviceId: string, deviceType = "Meter"): AnyDevice => ({
  deviceId,
  deviceName: deviceId,
  deviceType,
  enableCloudService: true,
  hubDeviceId: "hub-1",
});

const status = (deviceId: string, temperature: number): DeviceStatusResponseBody => ({
  deviceId,
  deviceType: "Meter",
  hubDeviceId: "hub-1",
  temperature,
});

const setDevices = (deviceList: AnyDevice[]) => sessionChanged({ deviceList, infraredRemoteList: [] });

describe("device status state", () => {
  it("discards cached and in-flight status when cloud access is disabled", () => {
    let state = deviceReducer(undefined, setDevices([device("a")]));
    state = deviceReducer(state, fetchDeviceStatus.pending("cached", "a"));
    state = deviceReducer(state, fetchDeviceStatus.fulfilled(
      { deviceId: "a", status: status("a", 23), sessionGeneration: 1 }, "cached", "a"
    ));
    state = deviceReducer(state, fetchDeviceStatus.pending("late", "a"));
    for (const enabled of [false, true]) {
      state = deviceReducer(state, fetchDevices.pending("list", undefined));
      state = deviceReducer(state, fetchDevices.fulfilled(
        { devices: [{ ...device("a"), enableCloudService: enabled }], sessionGeneration: 1 }, "list", undefined
      ));
      expect(state.deviceStatuses.a).toBeUndefined();
      expect(state.deviceStatusMetadata.a).toBeUndefined();
    }
    state = deviceReducer(state, fetchDeviceStatus.fulfilled(
      { deviceId: "a", status: status("a", 25), sessionGeneration: 1 }, "late", "a"
    ));
    expect(state.deviceStatuses.a).toBeUndefined();
  });

  it("keeps status, loading and errors attached to the correct device", () => {
    let state = deviceReducer(undefined, setDevices([device("a"), device("b")]));
    state = deviceReducer(state, fetchDeviceStatus.pending("b-request", "b"));
    state = deviceReducer(state, fetchDeviceStatus.fulfilled(
      { deviceId: "b", status: status("b", 24), sessionGeneration: 1 }, "b-request", "b"
    ));
    state = deviceReducer(state, fetchDeviceStatus.pending("reload-b", "b"));
    state = deviceReducer(state, fetchDeviceStatus.pending("a-request", "a"));
    state = deviceReducer(state, fetchDeviceStatus.fulfilled(
      { deviceId: "a", status: status("a", 21), sessionGeneration: 1 },
      "a-request",
      "a"
    ));

    expect(state.statusRequestIds).toEqual({ b: "reload-b" });
    expect(state.deviceStatuses.b?.temperature).toBe(24);
    expect(state.deviceStatusMetadata.b?.lastError).toBeNull();
    expect(state.deviceStatuses.a?.temperature).toBe(21);
  });

  it("includes a list refresh queued immediately after the last poll response", async () => {
    const { store, polling, refresh, reply, requests } = startPoll(["a"]);
    const unsubscribe = store.subscribe(() => {
      if (!store.getState().devices.deviceStatuses.a) return;
      unsubscribe();
      queueMicrotask(() => refresh(["a", "b"]));
    });
    reply("a");
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(requests()).toEqual(["a", "b"]);
    reply("b", 23);
    await polling;
    expect(store.getState().devices.deviceStatuses.b?.temperature).toBe(23);
  });

  it("keeps the result of a returning device, whether queued or in flight", async () => {
    const { store, polling, refresh, reply, requests } = startPoll(["a", "b", "c", "d"]);
    refresh(["b", "c"]);
    refresh(["a", "b", "c", "d"]);
    reply("a", 24);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(requests()).toEqual(["a", "b", "c", "d"]);
    reply("b");
    reply("c");
    reply("d", 27);
    await polling;
    expect(store.getState().devices.deviceStatuses.a?.temperature).toBe(24);
    expect(store.getState().devices.deviceStatuses.d?.temperature).toBe(27);
  });

  it("drops an older response after a newer request for the same device", () => {
    let state = deviceReducer(undefined, setDevices([device("a")]));
    state = deviceReducer(state, fetchDeviceStatus.pending("old-request", "a"));
    state = deviceReducer(state, fetchDeviceStatus.pending("new-request", "a"));
    state = deviceReducer(state, fetchDeviceStatus.fulfilled(
      { deviceId: "a", status: status("a", 22), sessionGeneration: 1 },
      "new-request",
      "a"
    ));
    state = deviceReducer(state, fetchDeviceStatus.fulfilled(
      { deviceId: "a", status: status("a", 15), sessionGeneration: 1 },
      "old-request",
      "a"
    ));

    expect(state.deviceStatuses.a?.temperature).toBe(22);
    expect(state.deviceStatusMetadata.a?.lastError).toBeNull();
  });

  it("keeps the last successful value and marks it stale on a failed refresh", () => {
    let state = deviceReducer(undefined, setDevices([device("a")]));
    state = deviceReducer(state, fetchDeviceStatus.pending("first", "a"));
    state = deviceReducer(state, fetchDeviceStatus.fulfilled(
      { deviceId: "a", status: status("a", 19), sessionGeneration: 1 },
      "first",
      "a"
    ));
    const lastFetched = state.deviceStatusMetadata.a?.lastFetched;
    state = deviceReducer(state, fetchDeviceStatus.pending("second", "a"));
    state = deviceReducer(state, fetchDeviceStatus.rejected(
      new Error("offline"),
      "second",
      "a",
      { deviceId: "a", error: "offline", sessionGeneration: 1 }
    ));

    expect(state.deviceStatuses.a?.temperature).toBe(19);
    expect(state.deviceStatusMetadata.a?.lastFetched).toBe(lastFetched);
    expect(state.deviceStatusMetadata.a?.lastError).toBe("offline");
  });

  it("shares detail 429 backoff and defers a command refresh until the next batch", async () => {
    let now = Date.now();
    const dateNow = jest.spyOn(Date, "now").mockImplementation(() => now);
    const getStatus = window.switchBotBridge.getDeviceStatus as jest.Mock;
    getStatus.mockReset().mockImplementation(async (id: string) => ({
      success: true,
      data: { statusCode: 100, body: status(id, id === "a" ? 20 : 21) },
    }));
    getStatus.mockResolvedValueOnce({ success: false, status: 429, error: "Rate limited" });
    (window.switchBotBridge.sendCommand as jest.Mock).mockReset().mockResolvedValue({
      success: true,
      data: { statusCode: 100, message: "OK", body: {} },
    });
    try {
      const store = configureStore({
        reducer: {
          devices: deviceReducer,
          settings: () => ({ isTokenValidated: true }),
          scenes: () => ({}),
        },
      });
      store.dispatch(setDevices([device("a"), device("b")]));

      const detail = await store.dispatch(fetchDeviceStatus("a"));
      expect(fetchDeviceStatus.rejected.match(detail)).toBe(true);
      expect(store.getState().devices.deviceStatusMetadata.a?.lastError).toBe(API_RATE_LIMIT_ERROR);
      expect(store.getState().devices.pollingRetryAt).toBeGreaterThan(Date.now());
      expect(store.getState().devices.pollRateLimitAttempts).toBe(1);

      // Explicit refresh remains available during the shared wait.
      await store.dispatch(fetchDeviceStatus("a"));
      expect(getStatus).toHaveBeenCalledTimes(2);
      expect(store.getState().devices.pollRateLimitAttempts).toBe(1);

      const retryAt = store.getState().devices.pollingRetryAt;
      await store.dispatch(sendDeviceCommand({ deviceId: "a", command: "turnOn" }));
      expect(getStatus).toHaveBeenCalledTimes(2);
      expect(store.getState().devices.pollingRetryAt).toBe(retryAt);
      expect(store.getState().devices.deviceStatusMetadata.a?.lastError).toBe(API_RATE_LIMIT_ERROR);

      now = retryAt + 1;
      await store.dispatch(pollAllDeviceStatuses());
      expect(getStatus).toHaveBeenCalledTimes(4);
      expect(getStatus.mock.calls.slice(2).map(([id]) => id)).toEqual(["a", "b"]);
      expect(store.getState().devices.pollingRetryAt).toBe(0);
    } finally {
      dateNow.mockRestore();
      getStatus.mockReset().mockResolvedValue({
        success: true,
        data: { statusCode: 100, body: {} },
      });
      (window.switchBotBridge.sendCommand as jest.Mock).mockReset().mockResolvedValue({
        success: true,
        data: { statusCode: 100, message: "OK", body: {} },
      });
    }
  });

  it("applies only the poll generation that still owns each device request", () => {
    let state = deviceReducer(undefined, setDevices([device("a")]));
    state = deviceReducer(state, pollAllDeviceStatuses.pending("poll-1", undefined));
    state = deviceReducer(state, beginPolledStatusRequest({ pollId: "poll-1", requestId: "poll-1:1", deviceId: "a" }));
    state = deviceReducer(state, fetchDeviceStatus.pending("manual", "a"));
    state = deviceReducer(state, completePolledStatusRequest({
      pollId: "poll-1", requestId: "poll-1:1",
      sessionGeneration: 1,
      result: { deviceId: "a", status: status("a", 15) },
    }));
    state = deviceReducer(state, endStatusPoll("poll-1"));

    expect(state.statusRequestIds.a).toBe("manual");
    expect(state.deviceStatuses.a).toBeUndefined();
  });

  it("does not mark a successful manual request as skipped when a limited poll closes", () => {
    let state = deviceReducer(undefined, setDevices([device("a"), device("b")]));
    state = deviceReducer(state, pollAllDeviceStatuses.pending("batch", undefined));
    state = deviceReducer(state, beginPolledStatusRequest({ pollId: "batch", requestId: "batch:1", deviceId: "a" }));
    state = deviceReducer(state, completePolledStatusRequest({
      pollId: "batch", requestId: "batch:1", sessionGeneration: 1,
      result: { deviceId: "a", error: API_RATE_LIMIT_ERROR, rateLimited: true },
    }));
    state = deviceReducer(state, fetchDeviceStatus.pending("manual", "b"));
    state = deviceReducer(state, fetchDeviceStatus.fulfilled(
      { deviceId: "b", status: status("b", 21), sessionGeneration: 1 }, "manual", "b"
    ));
    state = deviceReducer(state, endStatusPoll("batch"));
    expect(state.deviceStatuses.b?.temperature).toBe(21);
    expect(state.deviceStatusMetadata.b?.lastError).toBeNull();
  });

  it("backs off after a rate limit response and resets the delay after a healthy poll", () => {
    let state = deviceReducer(undefined, setDevices([device("a")]));
    state = deviceReducer(state, pollAllDeviceStatuses.pending("limited", undefined));
    state = deviceReducer(state, beginPolledStatusRequest({ pollId: "limited", requestId: "limited:1", deviceId: "a" }));
    state = deviceReducer(state, completePolledStatusRequest({
      pollId: "limited", requestId: "limited:1",
      sessionGeneration: 1,
      result: { deviceId: "a", error: API_RATE_LIMIT_ERROR, rateLimited: true },
    }));
    state = deviceReducer(state, endStatusPoll("limited"));
    expect(state.pollRateLimitAttempts).toBe(1);
    expect(state.pollingRetryAt).toBeGreaterThan(Date.now());

    state = deviceReducer(state, pollAllDeviceStatuses.pending("healthy", undefined));
    state = deviceReducer(state, beginPolledStatusRequest({ pollId: "healthy", requestId: "healthy:1", deviceId: "a" }));
    state = deviceReducer(state, completePolledStatusRequest({
      pollId: "healthy", requestId: "healthy:1",
      sessionGeneration: 1,
      result: { deviceId: "a", status: status("a", 20) },
    }));
    state = deviceReducer(state, endStatusPoll("healthy"));
    expect(state.pollRateLimitAttempts).toBe(0);
    expect(state.pollingRetryAt).toBe(0);
  });

  it("does not interpret a matching error message as an HTTP 429", () => {
    let state = deviceReducer(undefined, setDevices([device("a")]));
    state = deviceReducer(state, pollAllDeviceStatuses.pending("not-http-429", undefined));
    state = deviceReducer(state, beginPolledStatusRequest({
      pollId: "not-http-429", requestId: "not-http-429:1", deviceId: "a",
    }));
    state = deviceReducer(state, completePolledStatusRequest({
      pollId: "not-http-429",
      requestId: "not-http-429:1",
      sessionGeneration: 1,
      result: { deviceId: "a", error: API_RATE_LIMIT_ERROR },
    }));

    expect(state.pollingRetryAt).toBe(0);
    expect(state.pollRateLimitAttempts).toBe(0);
    expect(state.deviceStatusMetadata.a?.lastError).toBe(API_RATE_LIMIT_ERROR);
  });

  it.each([null, undefined, "offline"])("finishes polling other devices after an unstructured rejection (%s)", async reason => {
    const get = window.switchBotBridge.getDeviceStatus as jest.Mock;
    get.mockReset().mockRejectedValueOnce(reason).mockImplementation(async (id: string) => ({
      success: true, data: { statusCode: 100, body: status(id, 25) },
    }));
    const store = configureStore({ reducer: { devices: deviceReducer, settings: () => ({ isTokenValidated: true }) } });
    store.dispatch(setDevices(["a", "b", "c", "d"].map(id => device(id))));
    await store.dispatch(pollAllDeviceStatuses());
    expect(store.getState().devices.deviceStatusMetadata.a?.lastError).toBe("Polling failed");
    expect(store.getState().devices.deviceStatuses.d?.temperature).toBe(25);
    await store.dispatch(pollAllDeviceStatuses());
    expect(store.getState().devices.deviceStatusMetadata.a?.lastError).toBeNull();
  });

  it("shares a late 429 and drops reads started before a deferred post-command refresh", async () => {
    const store = configureStore({ reducer: { devices: deviceReducer, settings: () => ({ isTokenValidated: true }) } });
    store.dispatch(setDevices([device("a"), device("b")]));
    store.dispatch(fetchDeviceStatus.pending("old", "b"));
    store.dispatch(fetchDeviceStatus.pending("new", "b"));
    store.dispatch(fetchDeviceStatus.rejected(Error("limited"), "old", "b", {
      deviceId: "b", error: API_RATE_LIMIT_ERROR, rateLimited: true, sessionGeneration: 1,
    }));
    expect(store.getState().devices.pollingRetryAt).toBeGreaterThan(Date.now());
    expect(store.getState().devices.statusRequestIds.b).toBe("new");
    store.dispatch(fetchDeviceStatus.pending("before", "a"));
    await store.dispatch(sendDeviceCommand({ deviceId: "a", command: "turnOn" }));
    store.dispatch(fetchDeviceStatus.fulfilled(
      { deviceId: "a", status: status("a", 18), sessionGeneration: 1 }, "before", "a"
    ));
    expect(store.getState().devices.deviceStatuses.a).toBeUndefined();
    expect(store.getState().devices.deviceStatusMetadata.a?.lastError).toBe(API_RATE_LIMIT_ERROR);
    const clock = jest.spyOn(Date, "now").mockReturnValue(store.getState().devices.pollingRetryAt + 1);
    try {
      store.dispatch(fetchDeviceStatus.pending("retry", "a"));
      store.dispatch(fetchDeviceStatus.fulfilled(
        { deviceId: "a", status: status("a", 23), sessionGeneration: 1 }, "retry", "a"
      ));
      expect(store.getState().devices.pollRateLimitAttempts).toBe(0);
      expect(store.getState().devices.deviceStatuses.a?.temperature).toBe(23);
    } finally {
      clock.mockRestore();
    }
  });

  it.each(["before", "during", "after"])("reads once after a 429 %s a command refresh without retrying the command", async when => {
    jest.useFakeTimers();
    const getStatus = window.switchBotBridge.getDeviceStatus as jest.Mock;
    const sendCommand = window.switchBotBridge.sendCommand as jest.Mock;
    getStatus.mockReset().mockImplementation(async (id: string) => ({
      success: true,
      data: { statusCode: 100, body: status(id, 27) },
    }));
    sendCommand.mockReset().mockResolvedValue({
      success: true,
      data: { statusCode: 100, message: "OK", body: {} },
    });
    try {
      const store = configureStore({
        reducer: {
          devices: deviceReducer,
          settings: () => ({ isTokenValidated: true, pollingIntervalSeconds: 0 }),
        },
      });
      store.dispatch(setDevices([device("a")]));
      if (when === "during") {
        store.dispatch(fetchDeviceStatus.pending("older", "a"));
        getStatus.mockImplementationOnce(async () => {
          store.dispatch(fetchDeviceStatus.rejected(Error("limited"), "older", "a", {
            deviceId: "a", error: API_RATE_LIMIT_ERROR, rateLimited: true, sessionGeneration: 1,
          }));
          return { success: false, status: 500, error: "Unavailable" };
        });
      } else {
        getStatus.mockResolvedValueOnce({ success: false, status: 429, error: "Rate limited" });
        if (when === "before") await store.dispatch(fetchDeviceStatus("a"));
      }
      await store.dispatch(sendDeviceCommand({ deviceId: "a", command: "turnOn" }));
      await jest.advanceTimersByTimeAsync(0);
      const retryAt = store.getState().devices.pollingRetryAt;
      expect(getStatus).toHaveBeenCalledTimes(1);

      await jest.advanceTimersByTimeAsync(retryAt - Date.now());
      expect(getStatus).toHaveBeenCalledTimes(2);
      expect(sendCommand).toHaveBeenCalledTimes(1);
      expect(store.getState().devices.deviceStatuses.a?.temperature).toBe(27);
      expect(store.getState().devices.pollRequestId).toBeNull();
    } finally {
      jest.useRealTimers();
      getStatus.mockReset().mockResolvedValue({ success: true, data: { statusCode: 100, body: {} } });
      sendCommand.mockReset().mockResolvedValue({
        success: true, data: { statusCode: 100, message: "OK", body: {} },
      });
    }
  });

  it.each(["new status request", "session clear"])("cancels a deferred command refresh after %s", async reason => {
    jest.useFakeTimers();
    const getStatus = window.switchBotBridge.getDeviceStatus as jest.Mock;
    const sendCommand = window.switchBotBridge.sendCommand as jest.Mock;
    getStatus.mockReset()
      .mockResolvedValueOnce({ success: false, status: 429, error: "Rate limited" })
      .mockResolvedValue({ success: true, data: { statusCode: 100, body: status("a", 27) } });
    sendCommand.mockReset().mockResolvedValue({
      success: true, data: { statusCode: 100, message: "OK", body: {} },
    });
    try {
      const store = configureStore({
        reducer: {
          devices: deviceReducer,
          settings: () => ({ isTokenValidated: true, pollingIntervalSeconds: 0 }),
        },
      });
      store.dispatch(setDevices([device("a")]));
      await store.dispatch(fetchDeviceStatus("a"));
      const retryAt = store.getState().devices.pollingRetryAt;
      await store.dispatch(sendDeviceCommand({ deviceId: "a", command: "turnOn" }));

      if (reason === "new status request") {
        await store.dispatch(fetchDeviceStatus("a"));
        expect(getStatus).toHaveBeenCalledTimes(2);
      } else {
        store.dispatch(sessionChanged(null));
      }

      await jest.advanceTimersByTimeAsync(retryAt - Date.now());
      expect(getStatus).toHaveBeenCalledTimes(reason === "new status request" ? 2 : 1);
    } finally {
      jest.useRealTimers();
      getStatus.mockReset().mockResolvedValue({ success: true, data: { statusCode: 100, body: {} } });
      sendCommand.mockReset().mockResolvedValue({
        success: true, data: { statusCode: 100, message: "OK", body: {} },
      });
    }
  });

  it.each([
    ["before", 429], ["before", 500],
    ["after", 200], ["after", 429], ["after", 500],
  ] as const)("handles a manual read %s the command retry deadline (HTTP %i)", async (when, code) => {
    jest.useFakeTimers();
    const getStatus = window.switchBotBridge.getDeviceStatus as jest.Mock;
    const sendCommand = window.switchBotBridge.sendCommand as jest.Mock;
    let resolveExplicit!: (reply: any) => void;
    getStatus.mockReset()
      .mockResolvedValueOnce({ success: false, status: 429, error: "Rate limited" })
      .mockImplementationOnce(() => new Promise(resolve => { resolveExplicit = resolve; }))
      .mockImplementation(async (id: string) => ({
        success: true, data: { statusCode: 100, body: status(id, 29) },
      }));
    sendCommand.mockReset().mockResolvedValue({
      success: true, data: { statusCode: 100, message: "OK", body: {} },
    });
    try {
      const store = configureStore({
        reducer: {
          devices: deviceReducer,
          settings: () => ({ isTokenValidated: true, pollingIntervalSeconds: 0 }),
        },
      });
      store.dispatch(setDevices([device("a")]));
      await store.dispatch(fetchDeviceStatus("a"));
      const retryAt = store.getState().devices.pollingRetryAt;
      await store.dispatch(sendDeviceCommand({ deviceId: "a", command: "turnOn" }));
      const explicitRefresh = store.dispatch(fetchDeviceStatus("a"));
      await jest.advanceTimersByTimeAsync(when === "after" ? retryAt - Date.now() : 10_000);
      expect(getStatus).toHaveBeenCalledTimes(2);
      resolveExplicit(code === 200
        ? { success: true, data: { statusCode: 100, body: status("a", 24) } }
        : { success: false, status: code, error: "Request failed" });
      await explicitRefresh;

      const nextRetryAt = store.getState().devices.pollingRetryAt;
      if (code === 429) {
        expect(store.getState().devices.pollRateLimitAttempts).toBe(when === "before" ? 1 : 2);
        expect(nextRetryAt).toBeGreaterThan(retryAt);
      }
      await jest.advanceTimersByTimeAsync(Math.max(500, nextRetryAt - Date.now()));
      expect(getStatus).toHaveBeenCalledTimes(code === 200 ? 2 : 3);
      expect(store.getState().devices.deviceStatuses.a?.temperature).toBe(code === 200 ? 24 : 29);
    } finally {
      jest.useRealTimers();
      getStatus.mockReset().mockResolvedValue({ success: true, data: { statusCode: 100, body: {} } });
      sendCommand.mockReset().mockResolvedValue({
        success: true, data: { statusCode: 100, message: "OK", body: {} },
      });
    }
  });

  it("keeps only the latest deferred refresh after a second successful command", async () => {
    jest.useFakeTimers();
    const getStatus = window.switchBotBridge.getDeviceStatus as jest.Mock;
    const sendCommand = window.switchBotBridge.sendCommand as jest.Mock;
    getStatus.mockReset()
      .mockResolvedValueOnce({ success: false, status: 429, error: "Rate limited" })
      .mockResolvedValue({ success: true, data: { statusCode: 100, body: status("a", 27) } });
    sendCommand.mockReset().mockResolvedValue({
      success: true, data: { statusCode: 100, message: "OK", body: {} },
    });
    try {
      const store = configureStore({
        reducer: {
          devices: deviceReducer,
          settings: () => ({ isTokenValidated: true, pollingIntervalSeconds: 0 }),
        },
      });
      store.dispatch(setDevices([device("a")]));
      await store.dispatch(fetchDeviceStatus("a"));
      const retryAt = store.getState().devices.pollingRetryAt;
      await store.dispatch(sendDeviceCommand({ deviceId: "a", command: "turnOn" }));
      await store.dispatch(sendDeviceCommand({ deviceId: "a", command: "turnOff" }));

      // A clock correction must not shorten the wait or lose the deferred read.
      const remaining = retryAt - Date.now();
      jest.setSystemTime(Date.now() - 1000);
      await jest.advanceTimersByTimeAsync(remaining);
      expect(getStatus).toHaveBeenCalledTimes(1);
      await jest.advanceTimersByTimeAsync(1000);
      expect(getStatus).toHaveBeenCalledTimes(2);
      expect(store.getState().devices.deviceStatuses.a?.temperature).toBe(27);
    } finally {
      jest.useRealTimers();
      getStatus.mockReset().mockResolvedValue({ success: true, data: { statusCode: 100, body: {} } });
      sendCommand.mockReset().mockResolvedValue({
        success: true, data: { statusCode: 100, message: "OK", body: {} },
      });
    }
  });

  it("clears a stale list error on a successful connection test", () => {
    let state = deviceReducer(undefined, setDevices([device("a")]));
    state = deviceReducer(state, fetchDevices.pending("list", undefined));
    state = deviceReducer(state, fetchDevices.rejected(Error("offline"), "list", undefined, "offline"));
    expect(state.error).toBe("offline");
    state = deviceReducer(state, sessionRefreshed({
      deviceList: [device("a")], infraredRemoteList: [], deviceListRevision: state.deviceListRevision,
    }));
    expect(state.error).toBeNull();
  });

  function startPoll(ids: string[]) {
    const replies = new Map<string, (value: unknown) => void>();
    const getStatus = window.switchBotBridge.getDeviceStatus as jest.Mock;
    getStatus.mockClear().mockImplementation((id: string) => new Promise(resolve => replies.set(id, resolve)));
    const store = configureStore({
      reducer: { devices: deviceReducer, settings: () => ({ isTokenValidated: true }) },
    });
    store.dispatch(setDevices(ids.map(id => device(id))));
    return {
      store,
      polling: store.dispatch(pollAllDeviceStatuses()),
      requests: () => getStatus.mock.calls.map(([id]) => id),
      replies,
      reply(id: string, temperature = 20) {
        replies.get(id)!({ success: true, data: { statusCode: 100, body: status(id, temperature) } });
      },
      refresh(next: string[], disabled?: string) {
        store.dispatch(fetchDevices.pending("refresh", undefined));
        store.dispatch(fetchDevices.fulfilled({
          devices: next.map(id => ({ ...device(id), enableCloudService: id !== disabled })),
          sessionGeneration: store.getState().devices.sessionGeneration,
        }, "refresh", undefined));
      },
    };
  }

  it("does not increase backoff for multiple 429 responses from one poll", async () => {
    const { store, polling, requests, replies } = startPoll(["a", "b", "c", "d"]);
    replies.get("a")!({ success: false, status: 429, error: "Rate limited" });
    replies.get("b")!({ success: false, status: 429, error: "Rate limited" });
    replies.get("c")!({ success: true, data: { statusCode: 100, body: status("c", 20) } });
    await polling;

    expect(requests()).toHaveLength(3);
    expect(store.getState().devices.pollRateLimitAttempts).toBe(1);
    expect(store.getState().devices.pollingRetryAt - Date.now()).toBeLessThanOrEqual(30_000);
  });

  it.each([200, 500, 429])("rejects stale device data after cloud reactivation (HTTP %i)", async code => {
    const { store, polling, refresh, requests, reply, replies } = startPoll(["a", "b"]);
    const staleReply = replies.get("a")!;
    refresh(["a", "b"], "a");
    refresh(["a", "b"]);
    reply("b");
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(requests()).toEqual(["a", "b", "a"]);
    staleReply(code === 200
      ? { success: true, data: { statusCode: 100, body: status("a", 12) } }
      : { success: false, status: code, error: "Stale failure" });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(store.getState().devices.deviceStatuses.a).toBeUndefined();
    expect(store.getState().devices.statusRequestIds.a).toBeDefined();
    reply("a", 26);
    await polling;
    expect(store.getState().devices.deviceStatuses.a?.temperature).toBe(26);
    expect(store.getState().devices.deviceStatusMetadata.a?.lastError).toBeNull();
    expect(store.getState().devices.pollRateLimitAttempts).toBe(code === 429 ? 1 : 0);
  });

  it("polls only the added device when a list refresh overlaps an existing request", async () => {
    const { store, polling, refresh, reply, requests } = startPoll(["a"]);
    refresh(["a", "b"]);
    reply("a");
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(requests()).toEqual(["a", "b"]);
    reply("b", 25);
    await polling;
    expect(store.getState().devices.deviceStatuses.b?.temperature).toBe(25);
    expect(store.getState().devices.statusRequestIds).toEqual({});
  });

  it("only marks in-flight devices as loading and skips a removed device in the queue", async () => {
    const { store, polling, refresh, reply, requests } = startPoll(["a", "b", "c", "d", "e"]);
    expect(Object.keys(store.getState().devices.statusRequestIds)).toEqual(["a", "b", "c"]);
    refresh(["a", "b", "c", "e"]);
    reply("b");
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(requests()).toEqual(["a", "b", "c", "e"]);
    expect(store.getState().devices.statusRequestIds.e).toBeDefined();
    reply("e");
    reply("a");
    reply("c");
    await polling;
    expect(store.getState().devices.statusRequestIds).toEqual({});
  });

  it("does not repeat a queued device when its manual refresh completes first", async () => {
    const { store, polling, reply, requests } = startPoll(["a", "b", "c", "d"]);
    const manual = store.dispatch(fetchDeviceStatus("d"));
    reply("d", 24);
    await manual;
    reply("a");
    reply("b");
    reply("c");
    await polling;
    expect(requests()).toEqual(["a", "b", "c", "d"]);
    expect(store.getState().devices.deviceStatuses.d?.temperature).toBe(24);
  });

  it("applies each poll result immediately and stops starting queued requests after a 429", async () => {
    const pendingReplies = new Map<string, (reply: any) => void>();
    const getDeviceStatus = window.switchBotBridge.getDeviceStatus as jest.Mock;
    getDeviceStatus.mockClear();
    getDeviceStatus.mockImplementation((deviceId: string) => new Promise((resolve) => {
      pendingReplies.set(deviceId, resolve);
    }));
    const store = configureStore({
      reducer: {
        devices: deviceReducer,
        settings: () => ({ isTokenValidated: true }),
        scenes: () => ({}),
      },
    });
    store.dispatch(setDevices(["a", "b", "c", "d", "e"].map((id) => device(id))));

    const polling = store.dispatch(pollAllDeviceStatuses());
    expect(getDeviceStatus).toHaveBeenCalledTimes(3);
    const duplicate = await store.dispatch(pollAllDeviceStatuses());
    expect(pollAllDeviceStatuses.rejected.match(duplicate)).toBe(true);
    expect(getDeviceStatus).toHaveBeenCalledTimes(3);
    pendingReplies.get("b")?.({
      success: true,
      data: { statusCode: 100, body: status("b", 24) },
    });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(store.getState().devices.deviceStatuses.b?.temperature).toBe(24);
    expect(getDeviceStatus).toHaveBeenCalledTimes(4);

    pendingReplies.get("a")?.({ success: false, status: 429, error: "Rate limited" });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(getDeviceStatus).toHaveBeenCalledTimes(4);

    pendingReplies.get("c")?.({ success: true, data: { statusCode: 100, body: status("c", 20) } });
    pendingReplies.get("d")?.({ success: true, data: { statusCode: 100, body: status("d", 21) } });
    await polling;

    expect(getDeviceStatus).toHaveBeenCalledTimes(4);
    expect(store.getState().devices.deviceStatuses.c?.temperature).toBe(20);
    expect(store.getState().devices.deviceStatuses.d?.temperature).toBe(21);
    expect(store.getState().devices.pollRateLimitAttempts).toBe(1);
    expect(store.getState().devices.pollRequestId).toBeNull();
    expect(store.getState().devices.statusRequestIds).toEqual({});
  });

  it("does not start queued status requests after the account changes", async () => {
    const pendingReplies = new Map<string, (reply: any) => void>();
    const getDeviceStatus = window.switchBotBridge.getDeviceStatus as jest.Mock;
    getDeviceStatus.mockClear();
    getDeviceStatus.mockImplementation((deviceId: string) => new Promise((resolve) => {
      pendingReplies.set(deviceId, resolve);
    }));
    const store = configureStore({
      reducer: {
        devices: deviceReducer,
        settings: () => ({ isTokenValidated: true }),
        scenes: () => ({}),
      },
    });
    store.dispatch(setDevices(["a", "b", "c", "d"].map((id) => device(id))));

    const polling = store.dispatch(pollAllDeviceStatuses());
    expect(getDeviceStatus).toHaveBeenCalledTimes(3);
    store.dispatch(sessionChanged({ deviceList: [device("new-account")], infraredRemoteList: [] }));
    pendingReplies.get("a")?.({
      success: true,
      data: { statusCode: 100, body: status("a", 24) },
    });
    pendingReplies.get("b")?.({
      success: true,
      data: { statusCode: 100, body: status("b", 25) },
    });
    pendingReplies.get("c")?.({
      success: true,
      data: { statusCode: 100, body: status("c", 26) },
    });
    await polling;

    expect(getDeviceStatus).toHaveBeenCalledTimes(3);
    expect(store.getState().devices.devices.map((item) => item.deviceId)).toEqual(["new-account"]);
    expect(store.getState().devices.deviceStatuses).toEqual({});
  });

  it("clears account-scoped cache and rejects older responses when the account changes", () => {
    let state = deviceReducer(undefined, setDevices([device("old-account")]));
    state = deviceReducer(state, fetchDeviceStatus.pending("old-request", "old-account"));
    state = deviceReducer(state, sessionChanged({
      deviceList: [device("new-account")],
      infraredRemoteList: [],
    }));
    state = deviceReducer(state, fetchDeviceStatus.fulfilled(
      { deviceId: "old-account", status: status("old-account", 30), sessionGeneration: 1 },
      "old-request",
      "old-account"
    ));

    expect(state.devices.map((item) => item.deviceId)).toEqual(["new-account"]);
    expect(state.deviceStatuses).toEqual({});
    expect(state.statusRequestIds).toEqual({});
    expect(state.deviceStatusMetadata).toEqual({});
  });

  it("keeps the session generation and active status request during a saved-credential refresh", () => {
    let state = deviceReducer(undefined, setDevices([device("a")]));
    state = deviceReducer(state, fetchDeviceStatus.pending("active-status", "a"));
    const generation = state.sessionGeneration;
    state = deviceReducer(state, sessionRefreshed({
      deviceList: [{ ...device("a"), deviceName: "Updated name" }],
      infraredRemoteList: [],
      deviceListRevision: state.deviceListRevision,
    }));

    expect(state.sessionGeneration).toBe(generation);
    expect(state.devices[0].deviceName).toBe("Updated name");
    expect(state.statusRequestIds.a).toBe("active-status");
  });

  it("keeps the newer validation result when an older list completes first", () => {
    let state = deviceReducer(undefined, fetchDevices.pending("slow", undefined));
    const deviceListRevision = state.deviceListRevision;
    state = deviceReducer(state, fetchDevices.fulfilled(
      { devices: [device("old")], sessionGeneration: state.sessionGeneration }, "slow", undefined
    ));
    state = deviceReducer(state, sessionRefreshed({
      deviceList: [device("new")], infraredRemoteList: [], deviceListRevision,
    }));
    expect(state.devices.map(d => d.deviceId)).toEqual(["new"]);
  });

  it("uses a successful validation when a later ordinary list failed", () => {
    let state = deviceReducer(undefined, setDevices([device("old")]));
    const deviceListRevision = state.deviceListRevision;
    state = deviceReducer(state, fetchDevices.pending("later", undefined));
    state = deviceReducer(state, fetchDevices.rejected(new Error(), "later", undefined, "offline"));
    state = deviceReducer(state, sessionRefreshed({
      deviceList: [device("new")], infraredRemoteList: [], deviceListRevision,
    }));
    expect(state.devices.map(item => item.deviceId)).toEqual(["new"]);
    expect(state.error).toBeNull();
  });

  it("discards an old list response after a saved-credential refresh", () => {
    let state = deviceReducer(undefined, setDevices([device("a")]));
    state = deviceReducer(state, fetchDevices.pending("slow-list", undefined));
    state = deviceReducer(state, sessionRefreshed({
      deviceList: [{ ...device("a"), deviceName: "Fresh list" }],
      infraredRemoteList: [],
      deviceListRevision: state.deviceListRevision,
    }));
    state = deviceReducer(state, fetchDevices.fulfilled(
      { devices: [device("stale")], sessionGeneration: 1 }, "slow-list", undefined
    ));

    expect(state.deviceListRequestId).toBeNull();
    expect(state.devices.map(item => item.deviceName)).toEqual(["Fresh list"]);
  });

  it("discards a saved-credential response after the account changes", () => {
    let state = deviceReducer(undefined, setDevices([device("old-account")]));
    const retryRevision = state.deviceListRevision;
    state = deviceReducer(state, sessionChanged({ deviceList: [device("new-account")], infraredRemoteList: [] }));
    state = deviceReducer(state, sessionRefreshed({
      deviceList: [device("old-account")],
      infraredRemoteList: [],
      deviceListRevision: retryRevision,
    }));

    expect(state.devices.map(item => item.deviceId)).toEqual(["new-account"]);
  });

  it("does not start a rate-limit wait from a stale account status response", () => {
    let state = deviceReducer(undefined, setDevices([device("a")]));
    state = deviceReducer(state, fetchDeviceStatus.pending("old-status", "a"));
    state = deviceReducer(state, sessionChanged(null));
    state = deviceReducer(state, fetchDeviceStatus.rejected(
      new Error("Rate limited"),
      "old-status",
      "a",
      { deviceId: "a", error: API_RATE_LIMIT_ERROR, rateLimited: true, sessionGeneration: 1 }
    ));

    expect(state.pollingRetryAt).toBe(0);
    expect(state.pollRateLimitAttempts).toBe(0);
  });

  it("normalizes remotes identically on validation and refresh, preserving the saved order on logout", async () => {
    const list = {
      deviceList: [device("a")],
      infraredRemoteList: [{ deviceId: "r", remoteType: "TV", deviceName: "TV", hubDeviceId: "hub" }],
    };
    const store = configureStore({ reducer: { devices: deviceReducer, settings: () => ({ isTokenValidated: true }) } });
    store.dispatch(loadDeviceOrder.fulfilled(["r", "a"], "order", undefined));
    store.dispatch(sessionChanged(list));
    const validated = store.getState().devices.devices;
    expect(validated[1]).toMatchObject({ deviceType: "TV", isInfraredRemote: true });
    (window.switchBotBridge.getDevices as jest.Mock).mockResolvedValueOnce({
      success: true, data: { statusCode: 100, body: list },
    });
    await store.dispatch(fetchDevices()).unwrap();
    expect(store.getState().devices.devices).toEqual(validated);
    store.dispatch(sessionChanged(null));
    expect(store.getState().devices.devices).toEqual([]);
    expect(store.getState().devices.deviceOrder).toEqual(["r", "a"]);
  });

  it("keeps overlapping commands and errors scoped to each device", () => {
    const a = { deviceId: "a", command: "turnOn" };
    const b = { ...a, deviceId: "b" };
    let state = deviceReducer(undefined, sendDeviceCommand.pending("a1", a));
    state = deviceReducer(state, sendDeviceCommand.pending("a2", a));
    state = deviceReducer(state, sendDeviceCommand.pending("b1", b));
    state = deviceReducer(state, sendDeviceCommand.rejected(new Error("offline"), "a1", a));
    expect(state.commandSendingByDevice).toEqual({ a: 1, b: 1 });
    expect(state.commandErrorByDevice).toEqual({ a: "offline" });
    state = deviceReducer(state, sendDeviceCommand.rejected(new Error("busy"), "a2", a));
    expect(state.commandSendingByDevice).toEqual({ b: 1 });
    state = deviceReducer(state, sessionChanged(null));
    expect(state.commandSendingByDevice).toEqual({});
    expect(state.commandErrorByDevice).toEqual({});
  });

  it("does not refresh an old account after an in-flight command completes", async () => {
    let resolveCommand: ((reply: { success: true; data: { statusCode: number; message: string; body: object } }) => void) | undefined;
    const commandPromise = new Promise<{ success: true; data: { statusCode: number; message: string; body: object } }>((resolve) => {
      resolveCommand = resolve;
    });
    const sendCommand = window.switchBotBridge.sendCommand as jest.Mock;
    const getDeviceStatus = window.switchBotBridge.getDeviceStatus as jest.Mock;
    sendCommand.mockReturnValueOnce(commandPromise);
    getDeviceStatus.mockClear();

    const store = configureStore({
      reducer: {
        devices: deviceReducer,
        settings: () => ({ isTokenValidated: true }),
        scenes: () => ({}),
      },
    });
    store.dispatch(setDevices([device("old-account")]));
    const pendingCommand = store.dispatch(sendDeviceCommand({
      deviceId: "old-account",
      command: "turnOn",
    }));
    store.dispatch(sessionChanged({ deviceList: [device("new-account")], infraredRemoteList: [] }));
    resolveCommand?.({ success: true, data: { statusCode: 100, message: "success", body: {} } });
    await pendingCommand;

    expect(getDeviceStatus).not.toHaveBeenCalled();
    expect(store.getState().devices.devices.map((item) => item.deviceId)).toEqual(["new-account"]);
    expect(store.getState().devices.commandSendingByDevice).toEqual({});
  });

  it("drops a pre-command status result when a successful command finishes while the device is absent", async () => {
    let resolveOldStatus!: (reply: { success: true; data: { statusCode: number; body: DeviceStatusResponseBody } }) => void;
    let resolveCommand!: (reply: { success: true; data: { statusCode: number; message: string; body: object } }) => void;
    const getDeviceStatus = window.switchBotBridge.getDeviceStatus as jest.Mock;
    const sendCommand = window.switchBotBridge.sendCommand as jest.Mock;
    getDeviceStatus.mockReset().mockImplementationOnce(() => new Promise(resolve => { resolveOldStatus = resolve; }));
    sendCommand.mockReset().mockImplementationOnce(() => new Promise(resolve => { resolveCommand = resolve; }));
    try {
      const store = configureStore({
        reducer: { devices: deviceReducer, settings: () => ({ isTokenValidated: true }) },
      });
      store.dispatch(setDevices([device("a")]));
      store.dispatch(fetchDeviceStatus.pending("cached", "a"));
      store.dispatch(fetchDeviceStatus.fulfilled(
        { deviceId: "a", status: status("a", 18), sessionGeneration: 1 }, "cached", "a"
      ));

      const oldStatus = store.dispatch(fetchDeviceStatus("a"));
      const command = store.dispatch(sendDeviceCommand({ deviceId: "a", command: "turnOn" }));
      store.dispatch(fetchDevices.pending("device-omitted", undefined));
      store.dispatch(fetchDevices.fulfilled({ devices: [], sessionGeneration: 1 }, "device-omitted", undefined));

      resolveCommand({ success: true, data: { statusCode: 100, message: "success", body: {} } });
      await command;
      expect(store.getState().devices.deviceStatuses.a).toBeUndefined();
      expect(store.getState().devices.statusRequestIds.a).toBeUndefined();

      resolveOldStatus({ success: true, data: { statusCode: 100, body: status("a", 22) } });
      await oldStatus;
      store.dispatch(fetchDevices.pending("device-returned", undefined));
      store.dispatch(fetchDevices.fulfilled({ devices: [device("a")], sessionGeneration: 1 }, "device-returned", undefined));
      expect(store.getState().devices.deviceStatuses.a).toBeUndefined();
      expect(store.getState().devices.deviceStatusMetadata.a).toBeUndefined();
    } finally {
      getDeviceStatus.mockReset().mockResolvedValue({ success: true, data: { statusCode: 100, body: {} } });
      sendCommand.mockReset().mockResolvedValue({
        success: true, data: { statusCode: 100, message: "OK", body: {} },
      });
    }
  });
});
