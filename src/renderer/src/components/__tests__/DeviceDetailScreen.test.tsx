import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { DeviceDetailScreen } from "../DeviceDetailScreen";
import deviceReducer from "../../store/slices/deviceSlice";
import settingsReducer from "../../store/slices/settingsSlice";
import scenesReducer from "../../store/slices/sceneSlice";
import { sessionChanged } from "../../store/session";

describe("DeviceDetailScreen confirmation preference", () => {
  const makeStore = () => {
    const store = configureStore({
      reducer: {
        devices: deviceReducer,
        settings: settingsReducer,
        scenes: scenesReducer,
      },
    });
    store.dispatch(sessionChanged({
      deviceList: [{
        deviceId: "bot-1",
        deviceName: "Test Bot",
        deviceType: "Bot",
        enableCloudService: false,
        hubDeviceId: "hub-1",
      }],
      infraredRemoteList: [],
    }));
    return store;
  };

  beforeEach(() => {
    (window.electronStore.get as jest.Mock).mockReset().mockResolvedValue(undefined);
    (window.electronStore.set as jest.Mock).mockReset().mockResolvedValue({ success: true });
    (window.electronStore.delete as jest.Mock).mockReset().mockResolvedValue({ success: true });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("keeps the confirmation switch and Bot controls disabled until the preference loads", async () => {
    let resolvePreference!: (value: unknown) => void;
    const preferencePromise = new Promise((resolve) => { resolvePreference = resolve; });
    (window.electronStore.get as jest.Mock).mockReturnValue(preferencePromise);
    const store = makeStore();

    render(
      <Provider store={store}>
        <DeviceDetailScreen deviceId="bot-1" onBack={jest.fn()} />
      </Provider>
    );

    expect(screen.getByText(
      "Cloud service is disabled for this device. Enable it in the SwitchBot app to view status."
    )).toBeInTheDocument();

    const confirmationSwitch = screen.getByLabelText("Confirm on/off/press actions");
    expect(confirmationSwitch).toBeDisabled();
    expect(screen.getByRole("button", { name: "Turn On" })).toBeDisabled();

    await act(async () => {
      resolvePreference(false);
      await Promise.resolve();
    });

    expect(confirmationSwitch).toBeEnabled();
    expect(screen.getByRole("button", { name: "Turn On" })).toBeEnabled();
  });

  it("keeps the in-tab confirmation setting consistent on reopening when the browser blocks storage", async () => {
    const previous = window.electronStore;
    const { createMockElectronStore } = await import("../../mock/mockElectronStore");
    window.electronStore = createMockElectronStore();
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw Error("quota"); });
    const store = makeStore();
    const mount = () => render(<Provider store={store}>
      <DeviceDetailScreen deviceId="bot-1" onBack={jest.fn()} />
    </Provider>);
    try {
      const view = mount();
      await act(async () => {});
      const toggle = () => screen.getByLabelText("Confirm on/off/press actions");
      await act(async () => { fireEvent.click(toggle()); });
      expect(toggle()).toBeChecked();
      expect(screen.getByText("Confirmation setting applies only to this tab.")).toBeInTheDocument();
      view.unmount();
      mount();
      await act(async () => {});
      expect(toggle()).toBeChecked();
      expect(screen.getByText("Confirmation setting applies only to this tab.")).toBeInTheDocument();
    } finally {
      window.electronStore = previous;
    }
  });

  it("does not treat an unread confirmation preference as disabled and recovers on reopen", async () => {
    const previous = window.electronStore;
    const { createMockElectronStore } = await import("../../mock/mockElectronStore");
    const key = "mock-electron-store:confirmOnOffPressActions.bot-1";
    window.localStorage.setItem(key, "true");
    const blocked = jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw Error("blocked"); });
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const store = makeStore();
    const mount = () => render(<Provider store={store}>
      <DeviceDetailScreen deviceId="bot-1" onBack={jest.fn()} />
    </Provider>);
    try {
      window.electronStore = createMockElectronStore();
      const view = mount();
      await act(async () => {});
      expect(screen.getByLabelText("Confirm on/off/press actions")).toBeChecked();
      blocked.mockRestore();
      expect(window.localStorage.getItem(key)).toBe("true");
      view.unmount();
      mount();
      await act(async () => {});
      expect(screen.getByLabelText("Confirm on/off/press actions")).toBeChecked();
    } finally {
      window.localStorage.removeItem(key);
      window.electronStore = previous;
    }
  });

  it("keeps the last saved value and reports a failed preference write", async () => {
    (window.electronStore.get as jest.Mock).mockResolvedValue(false);
    let resolveSave!: (value: unknown) => void;
    (window.electronStore.set as jest.Mock).mockReturnValue(
      new Promise((resolve) => { resolveSave = resolve; })
    );
    jest.spyOn(console, "error").mockImplementation(() => undefined);
    const store = makeStore();

    render(
      <Provider store={store}>
        <DeviceDetailScreen deviceId="bot-1" onBack={jest.fn()} />
      </Provider>
    );
    await act(async () => { await Promise.resolve(); });

    const confirmationSwitch = screen.getByLabelText("Confirm on/off/press actions");
    expect(confirmationSwitch).not.toBeChecked();
    fireEvent.click(confirmationSwitch);
    expect(screen.getByRole("button", { name: "Turn On" })).toBeDisabled();

    await act(async () => {
      resolveSave({ success: false, error: "simulated write failure" });
      await Promise.resolve();
    });

    expect(confirmationSwitch).not.toBeChecked();
    expect(screen.getByRole("button", { name: "Turn On" })).toBeEnabled();
    expect(screen.getByText(
      "Confirmation setting could not be saved. The previous setting is still active."
    )).toBeInTheDocument();
  });
});
