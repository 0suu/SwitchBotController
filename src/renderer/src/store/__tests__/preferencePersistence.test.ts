import { configureStore } from "@reduxjs/toolkit";
import settings, { setLanguage, setPinnedEnvironmentDeviceIds, setPollingInterval, setTheme } from "../slices/settingsSlice";
import devices, { setDeviceOrder } from "../slices/deviceSlice";
import scenes, { setNightLightSceneForDevice, setSceneOrder } from "../slices/sceneSlice";
import { store as appStore, createPreferencePersistenceMiddleware, retryFailedPreferenceSaves } from "../store";

const prefs = window.electronStore as jest.Mocked<typeof window.electronStore>;
const makeStore = () => configureStore({
  reducer: { settings, devices, scenes },
  middleware: defaults => defaults().concat(createPreferencePersistenceMiddleware()),
});
const flushSaves = async () => new Promise<void>(resolve => setTimeout(resolve, 0));

type SaveRequest = { key: string; value: unknown; resolve: (result: { success: boolean; error?: string }) => void };

beforeEach(() => {
  jest.clearAllMocks();
  prefs.set.mockReset().mockResolvedValue({ success: true });
  jest.spyOn(console, "error").mockImplementation(() => undefined);
});

afterEach(() => jest.restoreAllMocks());

it("persists user settings and device, scene and night-light order actions through one middleware", () => {
  const store = appStore;
  store.dispatch(setTheme("light"));
  store.dispatch(setLanguage("ja"));
  store.dispatch(setPollingInterval(172800));
  store.dispatch(setPinnedEnvironmentDeviceIds(["meter", "plug"]));
  store.dispatch(setDeviceOrder(["plug", "meter"]));
  store.dispatch(setSceneOrder(["scene-2", "scene-1"]));
  store.dispatch(setNightLightSceneForDevice({ deviceId: "lamp", sceneId: "scene-night" }));

  expect(prefs.set.mock.calls).toEqual([
    ["theme", "light"],
    ["language", "ja"],
    ["pollingIntervalSeconds", 172800],
    ["pinnedEnvironmentDeviceIds", ["meter", "plug"]],
    ["deviceOrder", ["plug", "meter"]],
    ["sceneOrder", ["scene-2", "scene-1"]],
    ["nightLightSceneAssignments", { lamp: "scene-night" }],
  ]);
});

it("ignores stale save results and keeps the latest failed value for retry", async () => {
  const store = makeStore();
  const requests: SaveRequest[] = [];
  prefs.set.mockImplementation((key, value) => new Promise(resolve => requests.push({ key, value, resolve })));
  store.dispatch(setTheme("dark"));
  store.dispatch(setTheme("light"));

  requests[1].resolve({ success: false });
  await flushSaves();
  expect(store.getState().settings.unsavedPreferences).toBe("failed");
  requests[0].resolve({ success: true });
  await flushSaves();
  expect(store.getState().settings.unsavedPreferences).toBe("failed");

  store.dispatch(retryFailedPreferenceSaves());
  expect(prefs.set.mock.calls).toEqual([["theme", "dark"], ["theme", "light"], ["theme", "light"]]);
  requests[2].resolve({ success: true });
  await flushSaves();
  expect(store.getState().settings.unsavedPreferences).toBeNull();
});

it("ignores a late failure after the newest save succeeded", async () => {
  const store = makeStore();
  const requests: SaveRequest[] = [];
  prefs.set.mockImplementation((key, value) => new Promise(resolve => requests.push({ key, value, resolve })));
  store.dispatch(setTheme("dark"));
  store.dispatch(setTheme("light"));
  requests[1].resolve({ success: true });
  await flushSaves();
  requests[0].resolve({ success: false });
  await flushSaves();
  expect(store.getState().settings.theme).toBe("light");
  expect(store.getState().settings.unsavedPreferences).toBeNull();
});

it("retries only failed keys and clears the warning after the final successful retry", async () => {
  const store = makeStore();
  const requests: SaveRequest[] = [];
  prefs.set.mockImplementation((key, value) => new Promise(resolve => requests.push({ key, value, resolve })));
  store.dispatch(setTheme("light"));
  store.dispatch(setLanguage("ja"));
  store.dispatch(setDeviceOrder(["plug", "meter"]));
  requests[0].resolve({ success: false });
  requests[1].resolve({ success: false, error: "disk full" });
  requests[2].resolve({ success: false });
  await flushSaves();
  expect(store.getState().settings.unsavedPreferences).toBe("failed");
  expect(store.getState().settings.theme).toBe("light");
  expect(store.getState().devices.deviceOrder).toEqual(["plug", "meter"]);

  store.dispatch(retryFailedPreferenceSaves());
  store.dispatch(retryFailedPreferenceSaves());
  expect(prefs.set.mock.calls.map(([key]) => key)).toEqual([
    "theme", "language", "deviceOrder", "theme", "language", "deviceOrder",
  ]);
  requests[3].resolve({ success: true });
  requests[4].resolve({ success: false });
  await flushSaves();
  expect(store.getState().settings.unsavedPreferences).toBe("failed");
  requests[5].resolve({ success: true });
  await flushSaves();
  expect(store.getState().settings.unsavedPreferences).toBe("failed");

  store.dispatch(retryFailedPreferenceSaves());
  expect(prefs.set.mock.calls.map(([key]) => key)).toEqual([
    "theme", "language", "deviceOrder", "theme", "language", "deviceOrder", "language",
  ]);
  expect(requests[6]).toMatchObject({ key: "language", value: "ja" });
  requests[6].resolve({ success: true });
  await flushSaves();
  expect(store.getState().settings.unsavedPreferences).toBeNull();
});

it("shows a warning when the preference bridge rejects", async () => {
  const store = makeStore();
  prefs.set.mockRejectedValueOnce(new Error("storage unavailable"));
  store.dispatch(setPinnedEnvironmentDeviceIds(["meter"]));
  await flushSaves();
  expect(store.getState().settings.unsavedPreferences).toBe("failed");
});

it("retries the saved polling interval, scene order and night-light assignment together", async () => {
  const store = makeStore();
  prefs.set.mockResolvedValue({ success: false });
  store.dispatch(setPollingInterval(172800));
  store.dispatch(setSceneOrder(["scene"]));
  store.dispatch(setNightLightSceneForDevice({ deviceId: "lamp", sceneId: "scene" }));
  await flushSaves();
  prefs.set.mockResolvedValue({ success: true });
  store.dispatch(retryFailedPreferenceSaves());
  expect(store.getState().settings.unsavedPreferences).toBe("retrying");
  await flushSaves();
  expect(prefs.set.mock.calls.slice(3)).toEqual([
    ["pollingIntervalSeconds", 172800],
    ["sceneOrder", ["scene"]],
    ["nightLightSceneAssignments", { lamp: "scene" }],
  ]);
  expect(store.getState().settings.unsavedPreferences).toBeNull();
});

it("keeps an edit made while a failed setting is being retried", async () => {
  const store = makeStore();
  const requests: SaveRequest[] = [];
  prefs.set.mockImplementation((key, value) => new Promise(resolve => requests.push({ key, value, resolve })));
  store.dispatch(setTheme("dark"));
  requests[0].resolve({ success: false });
  await flushSaves();
  store.dispatch(retryFailedPreferenceSaves());
  store.dispatch(setTheme("light"));
  expect(store.getState().settings.unsavedPreferences).toBe("retrying");
  requests[2].resolve({ success: true });
  requests[1].resolve({ success: false });
  await flushSaves();
  store.dispatch(retryFailedPreferenceSaves());
  expect(store.getState().settings.unsavedPreferences).toBeNull();
  expect(prefs.set.mock.calls).toEqual([["theme", "dark"], ["theme", "dark"], ["theme", "light"]]);
});
