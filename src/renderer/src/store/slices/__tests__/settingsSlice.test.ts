import { configureStore } from "@reduxjs/toolkit";
import settings, {
  loadApiCredentials, clearApiCredentials, validateAndSaveApiCredentials,
  setPollingInterval, testApiCredentials, setTheme
} from "../settingsSlice";
import devices, { fetchDevices, sendDeviceCommand } from "../deviceSlice";
import scenes, { executeScene } from "../sceneSlice";
import { createPreferencePersistenceMiddleware } from "../../store";

const makeStore = () => configureStore({
  reducer: { settings, devices, scenes },
  middleware: defaults => defaults().concat(createPreferencePersistenceMiddleware()),
});
const bridge = window.switchBotBridge as jest.Mocked<typeof window.switchBotBridge>;
const prefs = window.electronStore as jest.Mocked<typeof window.electronStore>;
const saved = { token: "candidate", secret: "not-persisted-in-redux" };
const reply = { success: true, data: { statusCode: 100, body: {
  deviceList: [{ deviceId: "meter", deviceType: "Meter" }], infraredRemoteList: []
} } };
type DeviceListReply = Awaited<ReturnType<typeof bridge.getDevices>>;

beforeEach(() => {
  jest.clearAllMocks();
  bridge.hasCredentials.mockResolvedValue(true);
  bridge.getDevices.mockResolvedValue(reply);
  prefs.getAll.mockResolvedValue({});
});

it("reuses one validation response across startup and StrictMode re-entry", async () => {
  const store = makeStore();
  await Promise.all([store.dispatch(loadApiCredentials()), store.dispatch(loadApiCredentials())]);
  expect(bridge.getDevices).toHaveBeenCalledTimes(1);
  expect(store.getState().devices.devices[0].deviceId).toBe("meter");
  expect(prefs.set).not.toHaveBeenCalled();
});

it("preserves the current account after an invalid candidate, then drops its session after a partial clear failure", async () => {
  const store = makeStore();
  await store.dispatch(loadApiCredentials());
  bridge.validateCredentials.mockResolvedValueOnce({ success: false, status: 401, error: "Unauthorized" });
  expect(await store.dispatch(validateAndSaveApiCredentials(saved))).toBe(false);
  expect(store.getState().settings).toMatchObject({ isTokenValidated: true, validationError: true });
  bridge.clearCredentials.mockResolvedValueOnce({ success: false });
  expect(await store.dispatch(clearApiCredentials())).toBe(false);
  expect(store.getState().devices.devices).toHaveLength(0);
  expect(store.getState().settings).toMatchObject({
    hasCredentials: false,
    incompleteCredentials: true,
    isTokenValidated: false,
    validationError: true,
  });
  await store.dispatch(clearApiCredentials());
  expect(store.getState().devices.devices).toHaveLength(0);
  expect(store.getState().settings.hasCredentials).toBe(false);
});

it("keeps the cleanup guidance and blocks the session after a clear IPC error", async () => {
  const store = makeStore();
  await store.dispatch(loadApiCredentials());
  bridge.clearCredentials.mockRejectedValueOnce(new Error("IPC channel closed"));
  expect(await store.dispatch(clearApiCredentials())).toBe(false);
  expect(store.getState().devices.devices).toHaveLength(0);
  expect(store.getState().settings).toMatchObject({
    hasCredentials: false,
    incompleteCredentials: true,
    isTokenValidated: false,
    validationMessage: "Credential removal incomplete",
  });
});

it("leaves credential replacement and removal available when the status check rejects", async () => {
  const store = makeStore();
  const original = bridge.credentialStatus;
  bridge.credentialStatus = jest.fn().mockRejectedValueOnce(new Error("IPC unavailable")).mockResolvedValue("incomplete");
  try {
    await store.dispatch(loadApiCredentials());
    expect(store.getState().settings).toMatchObject({
      hasCredentials: true, incompleteCredentials: false, validationError: true,
    });
    expect(await store.dispatch(testApiCredentials())).toBe(false);
    expect(store.getState().settings).toMatchObject({
      initialized: true, hasCredentials: false, incompleteCredentials: true, validationError: true,
    });
    expect(bridge.getDevices).not.toHaveBeenCalled();
  } finally {
    bridge.credentialStatus = original;
  }
});

it("admits only one validation while changing screens", async () => {
  const store = makeStore();
  bridge.validateCredentials.mockResolvedValueOnce(reply);
  const first = store.dispatch(validateAndSaveApiCredentials(saved));
  const duplicate = store.dispatch(validateAndSaveApiCredentials(saved));
  expect(await Promise.all([first, duplicate])).toEqual([true, false]);
  expect(bridge.validateCredentials).toHaveBeenCalledTimes(1);
  expect(JSON.stringify(store.getState())).not.toContain(saved.secret);
});

it("recovers after a transient error, without deleting credentials", async () => {
  const store = makeStore();
  bridge.getDevices.mockRejectedValueOnce(new Error("offline"));
  await store.dispatch(loadApiCredentials());
  expect(store.getState().settings).toMatchObject({ hasCredentials: true, isTokenValidated: false, validationMessage: "offline" });
  await store.dispatch(testApiCredentials());
  expect(store.getState().settings.isTokenValidated).toBe(true);
});

it("refreshes saved credentials without clearing in-flight command and scene failures", async () => {
  const store = makeStore();
  await store.dispatch(loadApiCredentials());
  const command = { deviceId: "meter", command: "turnOn" };
  const generation = store.getState().devices.sessionGeneration;
  store.dispatch(sendDeviceCommand.pending("command-1", command));
  store.dispatch(executeScene.pending("scene-1-request", "scene-1"));

  bridge.getDevices.mockResolvedValueOnce({
    success: true,
    data: { statusCode: 100, body: {
      deviceList: [{ deviceId: "meter", deviceName: "Updated meter", deviceType: "Meter" }],
      infraredRemoteList: [],
    } },
  });
  expect(await store.dispatch(testApiCredentials())).toBe(true);
  expect(store.getState().devices.sessionGeneration).toBe(generation);
  expect(store.getState().devices.devices[0].deviceName).toBe("Updated meter");
  expect(store.getState().devices.commandSendingByDevice.meter).toBe(1);
  expect(store.getState().scenes.executingById["scene-1"]).toBe(true);

  store.dispatch(sendDeviceCommand.rejected(new Error("command offline"), "command-1", command));
  store.dispatch(executeScene.rejected(new Error("scene offline"), "scene-1-request", "scene-1"));
  expect(store.getState().devices.commandErrorByDevice.meter).toBe("command offline");
  expect(store.getState().scenes.executionErrorById["scene-1"]).toBe("scene offline");
});

it("keeps a later ordinary device-list response when saved-credential validation finishes late", async () => {
  const store = makeStore();
  await store.dispatch(loadApiCredentials());
  let resolveSaved!: (value: DeviceListReply) => void;
  let resolveRefresh!: (value: DeviceListReply) => void;
  bridge.getDevices
    .mockImplementationOnce(() => new Promise(resolve => { resolveSaved = resolve; }))
    .mockImplementationOnce(() => new Promise(resolve => { resolveRefresh = resolve; }));

  const savedTest = store.dispatch(testApiCredentials());
  const refresh = store.dispatch(fetchDevices());
  resolveRefresh({
    success: true,
    data: { statusCode: 100, body: {
      deviceList: [{ deviceId: "meter", deviceName: "Newer list", deviceType: "Meter" }],
      infraredRemoteList: [],
    } },
  });
  await refresh;
  resolveSaved({
    success: true,
    data: { statusCode: 100, body: {
      deviceList: [{ deviceId: "meter", deviceName: "Older test list", deviceType: "Meter" }],
      infraredRemoteList: [],
    } },
  });
  await savedTest;

  expect(store.getState().devices.devices[0].deviceName).toBe("Newer list");
});

it("keeps legacy pins on failed migration and rejects invalid intervals", async () => {
  const store = makeStore();
  prefs.getAll.mockResolvedValueOnce({ pinnedEnvironmentDeviceId: "meter", pollingIntervalSeconds: 3000000, language: "ja" });
  prefs.set.mockResolvedValueOnce({ success: false });
  await store.dispatch(loadApiCredentials());
  expect(prefs.delete).not.toHaveBeenCalled();
  for (const seconds of [-1, 1.5, Infinity, NaN, 2147484]) store.dispatch(setPollingInterval(seconds));
  expect(store.getState().settings).toMatchObject({ pollingIntervalSeconds: 60, pinnedEnvironmentDeviceIds: ["meter"], language: "ja" });
  store.dispatch(setPollingInterval(0));
  store.dispatch(setTheme("light"));
  expect(store.getState().settings).toMatchObject({ pollingIntervalSeconds: 0, theme: "light" });
});
