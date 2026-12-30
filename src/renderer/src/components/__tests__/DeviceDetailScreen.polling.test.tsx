import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { AnyDevice, DeviceStatusResponseBody } from "../../../../api/types";
import { DeviceDetailScreen } from "../DeviceDetailScreen";
import deviceReducer, {
  API_RATE_LIMIT_ERROR,
  beginPolledStatusRequest,
  completePolledStatusRequest,
  endStatusPoll,
  fetchDevices,
  fetchDeviceStatus,
  pollAllDeviceStatuses,
  sendDeviceCommand,
} from "../../store/slices/deviceSlice";
import settingsReducer from "../../store/slices/settingsSlice";
import scenesReducer from "../../store/slices/sceneSlice";
import { sessionChanged } from "../../store/session";

afterEach(() => { jest.useRealTimers(); });

const meter = (deviceId: string): AnyDevice => ({
  deviceId,
  deviceName: deviceId,
  deviceType: "Meter",
  enableCloudService: true,
  hubDeviceId: "hub-1",
});

const meterStatus = (deviceId: string, temperature: number): DeviceStatusResponseBody => ({
  deviceId,
  deviceType: "Meter",
  hubDeviceId: "hub-1",
  temperature,
});

function startPoll() {
  const pendingReplies = new Map<string, (reply: unknown) => void>();
  const getDeviceStatus = window.switchBotBridge.getDeviceStatus as jest.Mock;
  getDeviceStatus.mockReset().mockImplementation((deviceId: string) => new Promise((resolve) => {
    pendingReplies.set(deviceId, resolve);
  }));
  const store = configureStore({
    reducer: {
      devices: deviceReducer,
      settings: settingsReducer,
      scenes: scenesReducer,
    },
  });
  store.dispatch(sessionChanged({ deviceList: ["a", "b", "c", "d"].map(meter), infraredRemoteList: [] }));
  return { store, pendingReplies, getDeviceStatus };
}

it.each([null, "", "  "])("shows missing measurements as dashes in details (%s)", value => {
  const { store } = startPoll();
  const device = { ...meter("a"), deviceType: "Humidifier" };
  store.dispatch(sessionChanged({ deviceList: [device], infraredRemoteList: [] }));
  store.dispatch(fetchDeviceStatus.pending("cached", "a"));
  store.dispatch(fetchDeviceStatus.fulfilled({
    deviceId: "a", sessionGeneration: store.getState().devices.sessionGeneration,
    status: { ...device, temperature: value, humidity: value, power: value, nebulizationEfficiency: 0 },
  }, "cached", "a"));
  render(<Provider store={store}><DeviceDetailScreen deviceId="a" onBack={jest.fn()} /></Provider>);
  expect(screen.getAllByText("—")).toHaveLength(3);
  expect(screen.getByText("0%")).toBeInTheDocument();
  expect(screen.queryByText(/null|0\.0°C/)).toBeNull();
});

it.each([true, false])("refreshes an already processed device on detail entry (first request succeeded %s)", async success => {
  const { store, pendingReplies, getDeviceStatus } = startPoll();
  const poll = store.dispatch(pollAllDeviceStatuses());
  pendingReplies.get("a")!(success
    ? { success: true, data: { statusCode: 100, body: meterStatus("a", 21.5) } }
    : { success: false, error: "Temporary error" });
  await new Promise(resolve => setTimeout(resolve, 0));
  render(<Provider store={store}><DeviceDetailScreen deviceId="a" onBack={jest.fn()} /></Provider>);
  if (success) expect(screen.getByText("21.5°C")).toBeInTheDocument();
  expect(getDeviceStatus.mock.calls.map(([id]) => id)).toEqual(["a", "b", "c", "d", "a"]);
  await act(async () => {
    for (const id of ["a", "b", "c", "d"]) {
      pendingReplies.get(id)!({ success: true, data: { statusCode: 100, body: meterStatus(id, 25.1) } });
    }
    await poll;
  });
  expect(screen.getByText("25.1°C")).toBeInTheDocument();
});

it("blocks another detail request as soon as a worker hits a rate limit", async () => {
  const { store, pendingReplies, getDeviceStatus } = startPoll();
  const poll = store.dispatch(pollAllDeviceStatuses());
  pendingReplies.get("b")!({ success: false, error: "Temporary error" });
  pendingReplies.get("a")!({ success: false, status: 429, error: "Rate limited" });
  await new Promise(resolve => setTimeout(resolve, 0));
  render(<Provider store={store}><DeviceDetailScreen deviceId="b" onBack={jest.fn()} /></Provider>);
  expect(getDeviceStatus.mock.calls.filter(([id]) => id === "b")).toHaveLength(1);
  await act(async () => {
    for (const id of ["c", "d"]) {
      pendingReplies.get(id)!({ success: true, data: { statusCode: 100, body: meterStatus(id, 20) } });
    }
    await poll;
  });
  expect(store.getState().devices.pollRateLimitAttempts).toBe(1);
});

it("explains a skipped refresh without starting another request after a 429", async () => {
  const { store, pendingReplies, getDeviceStatus } = startPoll();
  const poll = store.dispatch(pollAllDeviceStatuses());
  render(<Provider store={store}><DeviceDetailScreen deviceId="d" onBack={jest.fn()} /></Provider>);
  expect(screen.getByText("Loading status...")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Refresh Status" })).toBeEnabled();
  await act(async () => {
    pendingReplies.get("a")!({ success: false, status: 429, error: "Rate limited" });
    for (const id of ["b", "c"]) {
      pendingReplies.get(id)!({ success: true, data: { statusCode: 100, body: meterStatus(id, 20) } });
    }
    await poll;
  });
  expect(getDeviceStatus).toHaveBeenCalledTimes(3);
  expect(screen.getByText(/API rate limit reached/)).toBeInTheDocument();
});

it.each(["expires during entry", "expires later", "manual success"])("resumes a deferred entry once after an earlier successful poll (%s)", async scenario => {
  jest.useFakeTimers();
  const { store, pendingReplies, getDeviceStatus } = startPoll();
  store.dispatch(pollAllDeviceStatuses.pending("limited", undefined));
  for (const deviceId of ["b", "a"]) {
    store.dispatch(beginPolledStatusRequest({ pollId: "limited", requestId: "limited:1", deviceId }));
    store.dispatch(completePolledStatusRequest({
      pollId: "limited", requestId: "limited:1", sessionGeneration: 1,
      result: deviceId === "b" ? { deviceId, status: meterStatus(deviceId, 20) }
        : { deviceId, error: API_RATE_LIMIT_ERROR, rateLimited: true },
    }));
  }
  store.dispatch(endStatusPoll("limited"));
  const retryAt = store.getState().devices.pollingRetryAt;
  jest.setSystemTime(retryAt - 1);
  // The first effect dispatches clearDeviceCommandError after deferring the request.
  const unsubscribe = store.subscribe(() => {
    if (scenario === "expires during entry") jest.setSystemTime(retryAt);
  });
  render(<Provider store={store}><DeviceDetailScreen deviceId="b" onBack={jest.fn()} /></Provider>);
  unsubscribe();
  expect(screen.queryByText(/API rate limit reached/)).toBeNull();
  if (scenario === "manual success") {
    fireEvent.click(screen.getByRole("button", { name: "Refresh Status" }));
    await act(async () => {
      pendingReplies.get("b")!({ success: true, data: { statusCode: 100, body: meterStatus("b", 21) } });
    });
  }
  await act(() => jest.advanceTimersByTimeAsync(2));
  expect(getDeviceStatus.mock.calls).toEqual([["b"]]);
});

it.each([true, false])("defers a detail refresh until the limit expires (cached %s)", async cached => {
  jest.useFakeTimers();
  const { store, getDeviceStatus, pendingReplies } = startPoll();
  if (cached) {
    store.dispatch(fetchDeviceStatus.pending("cache", "b"));
    store.dispatch(fetchDeviceStatus.fulfilled(
      { deviceId: "b", status: meterStatus("b", 18), sessionGeneration: 1 }, "cache", "b"
    ));
  }
  store.dispatch(pollAllDeviceStatuses.pending("limited", undefined));
  store.dispatch(beginPolledStatusRequest({ pollId: "limited", requestId: "limited:1", deviceId: "a" }));
  store.dispatch(completePolledStatusRequest({
    pollId: "limited", requestId: "limited:1", sessionGeneration: 1,
    result: { deviceId: "a", error: API_RATE_LIMIT_ERROR, rateLimited: true },
  }));
  store.dispatch(endStatusPoll("limited"));
  store.dispatch(fetchDevices.pending("list", undefined));
  store.dispatch(fetchDevices.fulfilled(
    { devices: [meter("b"), meter("added")], sessionGeneration: 1 }, "list", undefined
  ));
  const id = cached ? "b" : "added";
  render(<Provider store={store}><DeviceDetailScreen deviceId={id} onBack={jest.fn()} /></Provider>);
  if (cached) expect(screen.getByText("18.0°C")).toBeInTheDocument();
  expect(screen.getByText(/API rate limit reached/)).toBeInTheDocument();
  await act(() => jest.advanceTimersByTimeAsync(29_999));
  expect(getDeviceStatus).not.toHaveBeenCalled();
  await act(() => jest.advanceTimersByTimeAsync(1));
  expect(getDeviceStatus).toHaveBeenCalledTimes(1);
  expect(getDeviceStatus).toHaveBeenCalledWith(id);
  expect(screen.queryByText(/API rate limit reached/)).toBeNull();
  if (cached) {
    expect(screen.getByText(/Showing the last successful status/)).toBeInTheDocument();
    expect(screen.getByText(/Last successful update/)).toBeInTheDocument();
    await act(async () => {
      pendingReplies.get(id)!({ success: true, data: { statusCode: 100, body: meterStatus(id, 24) } });
    });
    expect(screen.getByText("24.0°C")).toBeInTheDocument();
    expect(screen.queryByText(/Showing the last successful status/)).toBeNull();
  }
});

it("does not duplicate a deferred command refresh with the detail retry", async () => {
  jest.useFakeTimers();
  const getDeviceStatus = window.switchBotBridge.getDeviceStatus as jest.Mock;
  const sendCommand = window.switchBotBridge.sendCommand as jest.Mock;
  getDeviceStatus.mockReset()
    .mockResolvedValueOnce({ success: false, status: 429, error: "Rate limited" })
    .mockResolvedValue({ success: true, data: { statusCode: 100, body: meterStatus("a", 22) } });
  sendCommand.mockReset().mockResolvedValue({
    success: true, data: { statusCode: 100, message: "OK", body: {} },
  });
  try {
    const store = configureStore({
      reducer: {
        devices: deviceReducer,
        settings: () => ({ isTokenValidated: true, pollingIntervalSeconds: 0 }),
        scenes: scenesReducer,
      },
    });
    store.dispatch(sessionChanged({ deviceList: [meter("a")], infraredRemoteList: [] }));
    await act(async () => { await store.dispatch(fetchDeviceStatus("a")); });
    const retryAt = store.getState().devices.pollingRetryAt;
    render(<Provider store={store}><DeviceDetailScreen deviceId="a" onBack={jest.fn()} /></Provider>);
    await act(async () => {
      await store.dispatch(sendDeviceCommand({ deviceId: "a", command: "turnOn" }));
    });

    expect(getDeviceStatus).toHaveBeenCalledTimes(1);
    await act(() => jest.advanceTimersByTimeAsync(retryAt - Date.now()));
    expect(getDeviceStatus).toHaveBeenCalledTimes(2);
    expect(getDeviceStatus).toHaveBeenLastCalledWith("a");
    expect(store.getState().devices.deviceStatuses.a?.temperature).toBe(22);
  } finally {
    getDeviceStatus.mockReset().mockResolvedValue({ success: true, data: { statusCode: 100, body: {} } });
    sendCommand.mockReset().mockResolvedValue({
      success: true, data: { statusCode: 100, message: "OK", body: {} },
    });
  }
});

it.each([true, false])("does not flag or retry a successful detail request after another device hits 429 (manual %s)", async manual => {
  jest.useFakeTimers();
  const { store, pendingReplies, getDeviceStatus } = startPoll();
  const poll = store.dispatch(pollAllDeviceStatuses());
  render(<Provider store={store}><DeviceDetailScreen deviceId="b" onBack={jest.fn()} /></Provider>);
  const finish = (id: string, temperature: number) =>
    pendingReplies.get(id)!({ success: true, data: { statusCode: 100, body: meterStatus(id, temperature) } });
  await act(async () => {
    finish("b", 19.2);
    await jest.advanceTimersByTimeAsync(0);
    pendingReplies.get("a")!({ success: false, status: 429, error: "Rate limited" });
    finish("c", 20);
    finish("d", 21);
    await poll;
  });
  if (manual) {
    fireEvent.click(screen.getByRole("button", { name: "Refresh Status" }));
    await act(async () => { finish("b", 21.7); });
  }
  const value = manual ? "21.7°C" : "19.2°C";
  expect(screen.getByText(value)).toBeInTheDocument();
  const warning = screen.queryByText(/API rate limit reached/);
  await act(() => jest.advanceTimersByTimeAsync(30_000));
  expect(getDeviceStatus.mock.calls.filter(([id]) => id === "b")).toHaveLength(manual ? 2 : 1);
  expect(warning).toBeNull();
  expect(screen.queryByText(/API rate limit reached/)).toBeNull();
});

it("refreshes a queued device opened after backoff even when a worker has not finished", async () => {
  jest.useFakeTimers();
  const { store, pendingReplies, getDeviceStatus } = startPoll();
  const poll = store.dispatch(pollAllDeviceStatuses());
  pendingReplies.get("a")!({ success: false, status: 429, error: "Rate limited" });
  await act(() => jest.advanceTimersByTimeAsync(30_001));
  render(<Provider store={store}><DeviceDetailScreen deviceId="d" onBack={jest.fn()} /></Provider>);
  expect(getDeviceStatus.mock.calls.map(([id]) => id)).toEqual(["a", "b", "c", "d"]);
  await act(async () => {
    for (const id of ["d", "b", "c"]) {
      pendingReplies.get(id)!({ success: true, data: { statusCode: 100, body: meterStatus(id, 20.8) } });
    }
    await poll;
  });
  expect(screen.getByText("20.8°C")).toBeInTheDocument();
  expect(screen.queryByText(/API rate limit reached/)).toBeNull();
});

it("keeps the last status visible and allows one manual refresh while the device is queued by a poll", async () => {
  const { store, pendingReplies, getDeviceStatus } = startPoll();
  store.dispatch(fetchDeviceStatus.pending("cached-d", "d"));
  store.dispatch(fetchDeviceStatus.fulfilled(
    { deviceId: "d", status: meterStatus("d", 23.9), sessionGeneration: 1 },
    "cached-d",
    "d"
  ));

  const poll = store.dispatch(pollAllDeviceStatuses());
  expect(getDeviceStatus.mock.calls.map(([id]) => id)).toEqual(["a", "b", "c"]);
  render(
    <Provider store={store}>
      <DeviceDetailScreen deviceId="d" onBack={jest.fn()} />
    </Provider>
  );

  expect(screen.getByText("23.9°C")).toBeInTheDocument();
  const refreshButton = screen.getByRole("button", { name: "Refresh Status" });
  expect(refreshButton).toBeEnabled();
  fireEvent.click(refreshButton);
  expect(getDeviceStatus.mock.calls.map(([id]) => id)).toEqual(["a", "b", "c", "d"]);
  expect(screen.getByText("23.9°C")).toBeInTheDocument();
  expect(screen.getByText("Loading status...")).toBeInTheDocument();

  await act(async () => {
    for (const id of ["d", "a", "b", "c"]) {
      pendingReplies.get(id)!({
        success: true,
        data: { statusCode: 100, body: meterStatus(id, id === "d" ? 24.1 : 20) },
      });
    }
    await poll;
  });

  expect(getDeviceStatus.mock.calls.filter(([id]) => id === "d")).toHaveLength(1);
  expect(screen.getByText("24.1°C")).toBeInTheDocument();
  expect(screen.queryByText("Loading status...")).not.toBeInTheDocument();
});

it("counts a pending rate-limit retry toward the next poll's three concurrent requests", async () => {
  jest.useFakeTimers();
  const { store, pendingReplies, getDeviceStatus } = startPoll();
  const success = (id: string) => pendingReplies.get(id)!({
    success: true, data: { statusCode: 100, body: meterStatus(id, 23) },
  });
  render(<Provider store={store}><DeviceDetailScreen deviceId="d" onBack={jest.fn()} /></Provider>);
  await act(async () => { success("d"); });

  await act(async () => {
    const poll = store.dispatch(pollAllDeviceStatuses());
    await jest.advanceTimersByTimeAsync(14_000);
    for (const id of ["a", "b", "c"]) success(id);
    await jest.advanceTimersByTimeAsync(14_000);
    pendingReplies.get("d")!({ success: false, status: 429, error: "Rate limited" });
    await poll;
  });
  await act(() => jest.advanceTimersByTimeAsync(32_000));
  expect(Object.keys(store.getState().devices.statusRequestIds)).toEqual(["d"]);
  getDeviceStatus.mockClear();
  await act(async () => {
    const next = store.dispatch(pollAllDeviceStatuses());
    expect(Object.keys(store.getState().devices.statusRequestIds)).toHaveLength(3);
    success("d");
    success("a");
    success("b");
    await jest.advanceTimersByTimeAsync(1);
    success("c");
    await next;
  });
  expect(getDeviceStatus.mock.calls.map(([id]) => id)).toEqual(["a", "b", "c"]);
});
