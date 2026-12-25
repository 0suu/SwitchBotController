import { AnyDevice, DeviceStatusResponseBody } from "../../../../../api/types";
import { sessionChanged } from "../../session";
import { configureStore } from "@reduxjs/toolkit";
import deviceReducer, {
  beginPolledStatusRequest,
  completePolledStatusRequest,
  fetchDeviceStatus,
  pollAllDeviceStatuses,
  sendDeviceCommand,
  setDevices,
  setSelectedDeviceId,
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

describe("device status state", () => {
  it("keeps selected status attached to its device while another device completes", () => {
    let state = deviceReducer(undefined, setDevices([device("a"), device("b")]));
    state = deviceReducer(state, setSelectedDeviceId("b"));
    state = deviceReducer(state, fetchDeviceStatus.pending("a-request", "a"));
    state = deviceReducer(state, fetchDeviceStatus.fulfilled(
      { deviceId: "a", status: status("a", 21), sessionGeneration: 0 },
      "a-request",
      "a"
    ));

    expect(state.selectedDevice.deviceId).toBe("b");
    expect(state.selectedDevice.status).toBeNull();
    expect(state.deviceStatuses.a?.temperature).toBe(21);
  });

  it("drops an older response after a newer request for the same device", () => {
    let state = deviceReducer(undefined, setDevices([device("a")]));
    state = deviceReducer(state, fetchDeviceStatus.pending("old-request", "a"));
    state = deviceReducer(state, fetchDeviceStatus.pending("new-request", "a"));
    state = deviceReducer(state, fetchDeviceStatus.fulfilled(
      { deviceId: "a", status: status("a", 22), sessionGeneration: 0 },
      "new-request",
      "a"
    ));
    state = deviceReducer(state, fetchDeviceStatus.fulfilled(
      { deviceId: "a", status: status("a", 15), sessionGeneration: 0 },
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
      { deviceId: "a", status: status("a", 19), sessionGeneration: 0 },
      "first",
      "a"
    ));
    const lastFetched = state.deviceStatusMetadata.a?.lastFetched;
    state = deviceReducer(state, fetchDeviceStatus.pending("second", "a"));
    state = deviceReducer(state, fetchDeviceStatus.rejected(
      new Error("offline"),
      "second",
      "a",
      { deviceId: "a", error: "offline", sessionGeneration: 0 }
    ));

    expect(state.deviceStatuses.a?.temperature).toBe(19);
    expect(state.deviceStatusMetadata.a?.lastFetched).toBe(lastFetched);
    expect(state.deviceStatusMetadata.a?.lastError).toBe("offline");
  });

  it("applies only the poll generation that still owns each device request", () => {
    let state = deviceReducer(undefined, setDevices([device("a")]));
    state = deviceReducer(state, pollAllDeviceStatuses.pending("poll-1", undefined));
    state = deviceReducer(state, beginPolledStatusRequest({ requestId: "poll-1", deviceIds: ["a"] }));
    state = deviceReducer(state, fetchDeviceStatus.pending("manual", "a"));
    state = deviceReducer(state, completePolledStatusRequest({
      requestId: "poll-1",
      sessionGeneration: 0,
      result: { deviceId: "a", status: status("a", 15) },
    }));
    state = deviceReducer(state, pollAllDeviceStatuses.fulfilled(
      { sessionGeneration: 0, rateLimited: false },
      "poll-1",
      undefined
    ));

    expect(state.statusRequestIds.a).toBe("manual");
    expect(state.deviceStatuses.a).toBeUndefined();
  });

  it("backs off after a rate limit response and resets the delay after a healthy poll", () => {
    let state = deviceReducer(undefined, setDevices([device("a")]));
    state = deviceReducer(state, pollAllDeviceStatuses.pending("limited", undefined));
    state = deviceReducer(state, beginPolledStatusRequest({ requestId: "limited", deviceIds: ["a"] }));
    state = deviceReducer(state, completePolledStatusRequest({
      requestId: "limited",
      sessionGeneration: 0,
      result: { deviceId: "a", error: "rate limited" },
    }));
    state = deviceReducer(state, pollAllDeviceStatuses.fulfilled(
      { sessionGeneration: 0, rateLimited: true },
      "limited",
      undefined
    ));
    expect(state.pollRateLimitAttempts).toBe(1);
    expect(state.pollingRetryAt).toBeGreaterThan(Date.now());

    state = deviceReducer(state, pollAllDeviceStatuses.pending("healthy", undefined));
    state = deviceReducer(state, beginPolledStatusRequest({ requestId: "healthy", deviceIds: ["a"] }));
    state = deviceReducer(state, completePolledStatusRequest({
      requestId: "healthy",
      sessionGeneration: 0,
      result: { deviceId: "a", status: status("a", 20) },
    }));
    state = deviceReducer(state, pollAllDeviceStatuses.fulfilled(
      { sessionGeneration: 0, rateLimited: false },
      "healthy",
      undefined
    ));
    expect(state.pollRateLimitAttempts).toBe(0);
    expect(state.pollingRetryAt).toBe(0);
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
      { deviceId: "old-account", status: status("old-account", 30), sessionGeneration: 0 },
      "old-request",
      "old-account"
    ));

    expect(state.devices.map((item) => item.deviceId)).toEqual(["new-account"]);
    expect(state.deviceStatuses).toEqual({});
    expect(state.selectedDevice.deviceId).toBeNull();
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
    expect(store.getState().devices.commandSending).toBe(false);
  });
});
