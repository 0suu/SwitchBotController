import { configureStore } from "@reduxjs/toolkit";
import settings, { setLanguage, setPinnedEnvironmentDeviceIds, setTheme } from "../slices/settingsSlice";
import devices, { setDeviceOrder } from "../slices/deviceSlice";
import scenes, { setNightLightSceneForDevice, setSceneOrder } from "../slices/sceneSlice";
import { createPreferencePersistenceMiddleware, retryFailedPreferenceSaves } from "../store";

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
  const store = makeStore();
  store.dispatch(setTheme("light"));
  store.dispatch(setLanguage("ja"));
  store.dispatch(setPinnedEnvironmentDeviceIds(["meter", "plug"]));
  store.dispatch(setDeviceOrder(["plug", "meter"]));
  store.dispatch(setSceneOrder(["scene-2", "scene-1"]));
  store.dispatch(setNightLightSceneForDevice({ deviceId: "lamp", sceneId: "scene-night" }));

  expect(prefs.set.mock.calls).toEqual([
    ["theme", "light"],
    ["language", "ja"],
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
  expect(store.getState().settings.unsavedPreferences).toBe(true);
  requests[0].resolve({ success: true });
  await flushSaves();
  expect(store.getState().settings.unsavedPreferences).toBe(true);

  store.dispatch(retryFailedPreferenceSaves());
  expect(prefs.set.mock.calls).toEqual([["theme", "dark"], ["theme", "light"], ["theme", "light"]]);
  requests[2].resolve({ success: true });
  await flushSaves();
  expect(store.getState().settings.unsavedPreferences).toBe(false);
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
  expect(store.getState().settings.unsavedPreferences).toBe(false);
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
  expect(store.getState().settings.unsavedPreferences).toBe(true);
  expect(store.getState().settings.theme).toBe("light");
  expect(store.getState().devices.deviceOrder).toEqual(["plug", "meter"]);

  store.dispatch(retryFailedPreferenceSaves());
  store.dispatch(retryFailedPreferenceSaves());
  expect(prefs.set.mock.calls.map(([key]) => key)).toEqual([
    "theme", "language", "deviceOrder", "theme", "language", "deviceOrder",
  ]);
  requests[3].resolve({ success: true });
  requests[4].resolve({ success: false });
  requests[5].resolve({ success: true });
  await flushSaves();
  expect(store.getState().settings.unsavedPreferences).toBe(true);

  store.dispatch(retryFailedPreferenceSaves());
  expect(prefs.set.mock.calls.map(([key]) => key)).toEqual([
    "theme", "language", "deviceOrder", "theme", "language", "deviceOrder", "language",
  ]);
  expect(requests[6]).toMatchObject({ key: "language", value: "ja" });
  requests[6].resolve({ success: true });
  await flushSaves();
  expect(store.getState().settings.unsavedPreferences).toBe(false);
});

it("shows a warning when the preference bridge rejects", async () => {
  const store = makeStore();
  prefs.set.mockRejectedValueOnce(new Error("storage unavailable"));
  store.dispatch(setPinnedEnvironmentDeviceIds(["meter"]));
  await flushSaves();
  expect(store.getState().settings.unsavedPreferences).toBe(true);
});
