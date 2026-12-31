import { StrictMode, act } from "react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { fireEvent, render, screen } from "@testing-library/react";
import App from "../App";
import settings, { setTheme } from "../store/slices/settingsSlice";
import scenes from "../store/slices/sceneSlice";
import devices from "../store/slices/deviceSlice";
import { createPreferencePersistenceMiddleware } from "../store/store";

const bridge = window.switchBotBridge as jest.Mocked<typeof window.switchBotBridge>;
const preferences = window.electronStore as jest.Mocked<typeof window.electronStore>;
const list = {
  deviceList: [
    ...Array.from({ length: 7 }, (_, i) => ({ deviceId: String(i), deviceType: "Meter", deviceName: "Room " + i })),
    { deviceId: "unknown", deviceName: "No Type" },
    { deviceId: "off", deviceType: "Meter", enableCloudService: false },
  ],
  infraredRemoteList: [{ deviceId: "ir", remoteType: "Others" }],
};
async function start(seconds: number, initialList = list) {
  const store = configureStore({ reducer: { devices, scenes, settings } });
  preferences.getAll.mockResolvedValue({ pollingIntervalSeconds: seconds });
  bridge.hasCredentials.mockResolvedValue(true);
  bridge.getDevices.mockResolvedValue({ success: true, data: { statusCode: 100, body: initialList } });
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(<StrictMode><Provider store={store}><App /></Provider></StrictMode>);
  });
  return view;
}

beforeEach(() => {
  jest.clearAllMocks();
  preferences.set.mockReset().mockResolvedValue({ success: true });
  jest.useFakeTimers();
});
afterEach(() => { jest.useRealTimers(); jest.restoreAllMocks(); });

it("reuses the validated list and pauses polling while hidden, including repeated visibility changes", async () => {
  const hidden = jest.spyOn(document, "hidden", "get").mockReturnValue(false);
  const view = await start(60);
  expect(bridge.getDevices).toHaveBeenCalledTimes(1);
  expect(screen.getByText("No Type")).toBeInTheDocument();
  expect(bridge.getDeviceStatus).toHaveBeenCalledTimes(7);
  await act(() => jest.advanceTimersByTimeAsync(86_999));
  expect(bridge.getDeviceStatus).toHaveBeenCalledTimes(7);
  hidden.mockReturnValue(true);
  await act(() => jest.advanceTimersByTimeAsync(87_001));
  expect(bridge.getDeviceStatus).toHaveBeenCalledTimes(7);
  hidden.mockReturnValue(false);
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    document.dispatchEvent(new Event("visibilitychange"));
  });
  expect(bridge.getDeviceStatus).toHaveBeenCalledTimes(14);
  await act(() => jest.advanceTimersByTimeAsync(87_000));
  expect(bridge.getDeviceStatus).toHaveBeenCalledTimes(21);
  view.unmount();
  await jest.advanceTimersByTimeAsync(87_000);
  expect(bridge.getDeviceStatus).toHaveBeenCalledTimes(21);
});

it("restores a two-day interval without polling early", async () => {
  await start(172_800);
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  expect(screen.getByRole("spinbutton")).toHaveValue(172_800);
  expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
  await act(() => jest.advanceTimersByTimeAsync(172_799_999));
  expect(bridge.getDeviceStatus).toHaveBeenCalledTimes(7);
  await act(() => jest.advanceTimersByTimeAsync(1));
  expect(bridge.getDeviceStatus).toHaveBeenCalledTimes(14);
});

it("keeps every device accessible on returning from details or settings", async () => {
  const deviceList = Array.from({ length: 25 }, (_, i) => ({
    deviceId: String(i), deviceType: "Meter", deviceName: "Room " + i,
  }));
  await start(0, { deviceList, infraredRemoteList: [] });
  const expectAllDevices = () => expect(screen.getAllByText(/^Room \d+$/)).toHaveLength(deviceList.length);
  expectAllDevices();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Room 24" })); });
  fireEvent.click(screen.getByRole("button", { name: "Back to List" }));
  expectAllDevices();
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  fireEvent.click(screen.getByRole("button", { name: "Devices" }));
  expectAllDevices();
  expect(bridge.getDevices).toHaveBeenCalledTimes(1);
});

it("keeps manual refresh available with automatic polling off", async () => {
  await start(0);
  await act(() => jest.advanceTimersByTimeAsync(86_400_000));
  expect(bridge.getDeviceStatus).toHaveBeenCalledTimes(7);
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Refresh" })); });
  expect(bridge.getDevices).toHaveBeenCalledTimes(2);
  expect(bridge.getDeviceStatus).toHaveBeenCalledTimes(14);
});

it("refreshes external scene changes once per visit even in Strict Mode", async () => {
  const scene = (sceneName: string) => ({
    success: true, data: { statusCode: 100, body: [{ sceneId: "night", sceneName }] },
  });
  bridge.getScenes.mockResolvedValueOnce(scene("Old name")).mockResolvedValueOnce(scene("New name"));
  await start(0);
  const openScenes = () => fireEvent.click(screen.getByRole("button", { name: "Scenes" }));
  await act(async () => { openScenes(); });
  expect(screen.getByText("Old name")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Devices" }));
  await act(async () => { openScenes(); });
  expect(bridge.getScenes).toHaveBeenCalledTimes(2);
  expect(screen.getByText("New name")).toBeInTheDocument();
  expect(screen.queryByText("Old name")).toBeNull();
});

it.each(["success", "failure"])(
  "retries scenes once after a prior %s request finishes during a later visit",
  async outcome => {
    const scene = (sceneName: string) => ({
      success: true, data: { statusCode: 100, body: [{ sceneId: "night", sceneName }] },
    });
    let resolveFirst!: (value: ReturnType<typeof scene>) => void;
    let rejectFirst!: (error: Error) => void;
    const firstRequest = new Promise<ReturnType<typeof scene>>((resolve, reject) => {
      resolveFirst = resolve;
      rejectFirst = reject;
    });
    bridge.getScenes
      .mockImplementationOnce(() => firstRequest)
      .mockResolvedValueOnce(scene("New name"));
    await start(0);
    const openScenes = async () => {
      await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Scenes" })); });
    };

    await openScenes();
    expect(bridge.getScenes).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Devices" }));
    await openScenes();
    expect(bridge.getScenes).toHaveBeenCalledTimes(1);

    await act(async () => {
      if (outcome === "success") resolveFirst(scene("Old name"));
      else rejectFirst(new Error("temporarily offline"));
      await firstRequest.catch(() => undefined);
    });
    await screen.findByText("New name");
    expect(bridge.getScenes).toHaveBeenCalledTimes(2);
    expect(screen.queryByText("Old name")).toBeNull();
  }
);

it("checks local credentials again before connecting when the OS unlocks", async () => {
  bridge.credentialStatus = jest.fn().mockResolvedValueOnce("unavailable")
    .mockResolvedValueOnce("unavailable").mockResolvedValue("ready");
  try {
    await start(0);
    expect(screen.getByText(/unlock/i)).toBeInTheDocument();
    const retry = () => fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await act(async () => { retry(); });
    expect(bridge.getDevices).not.toHaveBeenCalled();
    await act(async () => { retry(); });
    expect(bridge.credentialStatus).toHaveBeenCalledTimes(3);
    expect(bridge.getDevices).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Room 0")).toBeInTheDocument();
    expect(bridge.clearCredentials).not.toHaveBeenCalled();
  } finally {
    delete bridge.credentialStatus;
  }
});

it("allows incomplete credentials to be cleared but never retries them", async () => {
  bridge.credentialStatus = jest.fn().mockResolvedValue("incomplete");
  try {
    await start(0);
    expect(screen.getByText(/If clearing fails, check the settings file contents and permissions, then retry before restarting/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
    await act(async () => { window.dispatchEvent(new Event("online")); });
    expect(bridge.getDevices).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Open settings" }));
    expect(screen.queryByRole("button", { name: "Test saved connection" })).toBeNull();
    const clear = screen.getByRole("button", { name: "Clear Stored Credentials" });
    expect(clear).toBeEnabled();
    await act(async () => { fireEvent.click(clear); });
    expect(clear).toBeDisabled();
  } finally {
    delete bridge.credentialStatus;
  }
});

it("drops the active session and leaves clear enabled after a partial credential cleanup", async () => {
  const clearError = "Credential removal incomplete";
  bridge.credentialStatus = jest.fn().mockResolvedValue("incomplete");
  bridge.clearCredentials.mockResolvedValueOnce({ success: false, error: clearError });
  try {
    await start(0);
    fireEvent.click(screen.getByRole("button", { name: "Open settings" }));
    const clear = screen.getByRole("button", { name: "Clear Stored Credentials" });
    expect(clear).toBeEnabled();

    await act(async () => { fireEvent.click(clear); });
    expect(screen.getByText(/Some credentials could not be removed/)).toBeInTheDocument();
    expect(clear).toBeEnabled();
    expect(bridge.getDevices).not.toHaveBeenCalled();

    await act(async () => { fireEvent.click(clear); });
    expect(clear).toBeDisabled();
  } finally {
    delete bridge.credentialStatus;
  }
});

it("offers Settings instead of retry after an unsuccessful first save", async () => {
  bridge.hasCredentials.mockResolvedValueOnce(false);
  bridge.validateCredentials.mockResolvedValueOnce({ success: false, error: "Unauthorized" });
  await start(0);
  fireEvent.click(screen.getByRole("button", { name: "Settings" }));
  for (const label of ["Open Token", "Secret Key"]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value: "sample" } });
  }
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Validate and Save" })); });
  fireEvent.click(screen.getByRole("button", { name: "Devices" }));
  expect(screen.getByRole("button", { name: "Open settings" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Retry" })).toBeNull();
});

it("shows progress until a saved connection retry resolves", async () => {
  bridge.getDevices.mockRejectedValueOnce(new Error("offline"));
  await start(0);
  let finish!: (v: unknown) => void;
  bridge.getDevices.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(screen.getByRole("progressbar")).toBeInTheDocument();
  expect(screen.queryByText(/not validated/)).toBeNull();
  await act(async () => { finish({ success: true, data: { statusCode: 100, body: list } }); });
  expect(screen.getByText("Room 0")).toBeInTheDocument();
});

it.each(["en", "ja"])("keeps a scene failure outside the button in %s", async language => {
  const name = "Bedroom / 寝室 ".repeat(6).trim();
  const warning = "Command outcome unknown. Check device before retrying.";
  const store = configureStore({ reducer: { devices, scenes, settings } });
  preferences.getAll.mockResolvedValue({ language, pollingIntervalSeconds: 0 });
  preferences.get.mockImplementation(async key => key === "lastView" ? "scenes" : undefined);
  bridge.hasCredentials.mockResolvedValue(true);
  bridge.getDevices.mockResolvedValue({ success: true, data: { statusCode: 100, body: list } });
  bridge.getScenes.mockResolvedValueOnce({ success: true, data: {
    statusCode: 100, body: [{ sceneId: "night", sceneName: name }],
  } });
  bridge.executeScene.mockResolvedValueOnce({ success: false, error: warning });
  await act(async () => { render(<Provider store={store}><App /></Provider>); });
  const button = screen.getByRole("button", { name });
  await act(async () => { fireEvent.click(button); });
  const error = screen.getByText(language === "ja" ? /再試行する前に実機/ : warning);
  expect(error).toHaveAttribute("role", "alert");
  expect(button.nextElementSibling).toBe(error);
  expect(button).toHaveAccessibleName(name);
});


it("shows a localized save warning and clears it after Retry save succeeds", async () => {
  const store = configureStore({
    reducer: { devices, scenes, settings },
    middleware: defaults => defaults().concat(createPreferencePersistenceMiddleware()),
  });
  preferences.getAll.mockResolvedValue({ pollingIntervalSeconds: 0, language: "ja" });
  bridge.hasCredentials.mockResolvedValue(false);
  await act(async () => { render(<Provider store={store}><App /></Provider>); });
  jest.spyOn(console, "error").mockImplementation(() => undefined);
  preferences.set.mockRejectedValueOnce(new Error("disk full"));
  await act(async () => {
    store.dispatch(setTheme("light"));
    await Promise.resolve();
    await Promise.resolve();
  });
  const warning = "設定を保存できませんでした。このセッション中のみ有効です。";
  expect(screen.getByText(warning)).toBeInTheDocument();
  expect(store.getState().settings.theme).toBe("light");

  let finish!: (value: { success: boolean }) => void;
  preferences.set.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
  fireEvent.click(screen.getByRole("button", { name: "保存を再試行" }));
  expect(screen.getByRole("button", { name: "保存中…" })).toBeDisabled();
  await act(async () => { finish({ success: true }); });
  expect(screen.queryByText(warning)).toBeNull();
  expect(store.getState().settings.unsavedPreferences).toBeNull();
  expect(preferences.set).toHaveBeenCalledWith("theme", "light");
  expect(preferences.set).toHaveBeenCalledTimes(3); // Includes the startup last-view preference.
});
