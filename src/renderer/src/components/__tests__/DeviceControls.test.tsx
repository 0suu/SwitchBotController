import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { createTheme, ThemeProvider } from "@mui/material/styles";
import { DeviceControls } from "../DeviceControls";
import { AnyDevice } from "../../../../api/types";
import {
  COMMAND_TURN_ON,
  COMMAND_TYPE_COMMAND,
  DEFAULT_PARAMETER,
} from "../../constants/commandConstants";

let commandPromise: Promise<unknown> = Promise.resolve();
const mockSendDeviceCommand = jest.fn((payload: unknown) => () => commandPromise);

jest.mock("../../constants/commandConstants", () => {
  const actual = jest.requireActual("../../constants/commandConstants");
  return {
    ...actual,
    COMMAND_TURN_ON: "__test_turn_on__",
    DEFAULT_PARAMETER: "__test_default__",
    COMMAND_TYPE_COMMAND: "__test_command_type__",
  };
});

jest.mock("../../store/slices/deviceSlice", () => ({
  sendDeviceCommand: (payload: unknown) => mockSendDeviceCommand(payload),
  selectCommandErrorForDevice: () => null,
  selectIsCommandSendingForDevice: () => false,
}));

jest.mock("../../useTranslation", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

describe("DeviceControls", () => {
  const testTheme = createTheme({
    components: { MuiButtonBase: { defaultProps: { disableRipple: true } } },
  });
  const mockDevice: AnyDevice = {
    deviceId: "test-device-id",
    deviceName: "Test Device",
    deviceType: "Bot",
    enableCloudService: true,
    hubDeviceId: "hub-id",
  };

  const createTestStore = (nightScene?: { deviceId: string; sceneId: string }) =>
    configureStore({
      reducer: {
        settings: () => ({
          apiToken: "token",
          apiSecret: "secret",
          isTokenValidated: true,
        }),
        scenes: () => ({
          scenes: nightScene
            ? [{ sceneId: nightScene.sceneId, sceneName: "Bedtime" }]
            : [],
          isLoading: false,
          error: null,
          executingById: {},
          executionErrorById: {},
          lastFetched: null,
          lastExecutedSceneId: null,
          sceneOrder: [],
          sceneOrderLoaded: false,
          nightLightSceneMap: nightScene
            ? { [nightScene.deviceId]: nightScene.sceneId }
            : {},
          nightLightScenesLoaded: false,
        }),
      },
    });

  const controls = (store: ReturnType<typeof createTestStore>, device: AnyDevice = mockDevice, confirm?: boolean) => (
    <Provider store={store}>
      <ThemeProvider theme={testTheme}>
        <DeviceControls device={device} confirmOnOffPressActions={confirm} />
      </ThemeProvider>
    </Provider>
  );

  beforeEach(() => {
    mockSendDeviceCommand.mockClear();
    commandPromise = Promise.resolve();
    (window.electronStore.get as jest.Mock).mockReset().mockResolvedValue(undefined);
  });

  it("sends turn-on command payload using command constants", async () => {
    const store = createTestStore();

    render(controls(store, mockDevice, false));

    fireEvent.click(screen.getByRole("button", { name: "Turn On" }));
    await act(async () => { await commandPromise; });

    expect(mockSendDeviceCommand).toHaveBeenCalledWith({
      deviceId: mockDevice.deviceId,
      command: COMMAND_TURN_ON,
      parameter: DEFAULT_PARAMETER,
      commandType: COMMAND_TYPE_COMMAND,
    });
  });

  it("blocks Bot commands until its saved confirmation preference loads", async () => {
    let resolvePreference!: (value: unknown) => void;
    (window.electronStore.get as jest.Mock).mockImplementation(
      () => new Promise((resolve) => { resolvePreference = resolve; })
    );
    const store = createTestStore();

    render(controls(store));

    const turnOnButton = screen.getByRole("button", { name: "Turn On" });
    expect(turnOnButton).toBeDisabled();
    fireEvent.click(turnOnButton);
    expect(mockSendDeviceCommand).not.toHaveBeenCalled();

    await act(async () => {
      resolvePreference(true);
      await Promise.resolve();
    });

    fireEvent.click(turnOnButton);
    const confirmButton = screen.getByRole("button", { name: "Confirm" });
    await act(async () => {
      confirmButton.click();
      confirmButton.click();
      await commandPromise;
    });

    expect(mockSendDeviceCommand).toHaveBeenCalledTimes(1);
    expect(mockSendDeviceCommand).toHaveBeenCalledWith({
      deviceId: mockDevice.deviceId,
      command: COMMAND_TURN_ON,
      parameter: DEFAULT_PARAMETER,
      commandType: COMMAND_TYPE_COMMAND,
    });
  });

  it("requires confirmation when reading the saved setting fails", async () => {
    (window.electronStore.get as jest.Mock).mockRejectedValue(new Error("store unavailable"));
    const store = createTestStore();

    render(controls(store));

    await act(async () => { await Promise.resolve(); });
    fireEvent.click(screen.getByRole("button", { name: "Turn On" }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(mockSendDeviceCommand).not.toHaveBeenCalled();
  });

  it("keeps infrared Fan commands separate from a physical Fan", async () => {
    const remote: AnyDevice = { ...mockDevice, deviceType: "Fan", remoteType: "Fan", isInfraredRemote: true };
    await act(async () => { render(controls(createTestStore(), remote)); });
    expect(screen.queryByRole("slider", { name: "Fan speed" })).toBeNull();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Swing" })); });
    expect(mockSendDeviceCommand).toHaveBeenCalledWith(expect.objectContaining({ command: "swing" }));
  });

  it("restores the RGBICWW Ceiling Light scene controls without hiding model controls", async () => {
    const ceiling: AnyDevice = {
      ...mockDevice,
      deviceId: "rgbicww-ceiling",
      deviceType: "RGBICWW Ceiling Light",
    };
    const store = createTestStore({ deviceId: ceiling.deviceId, sceneId: "bedtime" });
    (window.switchBotBridge.getScenes as jest.Mock).mockResolvedValue({
      success: true,
      data: { statusCode: 100, body: [{ sceneId: "bedtime", sceneName: "Bedtime" }] },
    });
    (window.switchBotBridge.executeScene as jest.Mock).mockClear();

    await act(async () => {
      render(controls(store, ceiling));
    });

    expect(await screen.findByRole("button", { name: "Night Light" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Assign scene" })).toHaveTextContent("Bedtime");
    expect(screen.getByRole("button", { name: "Turn On Main Light" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Turn On Color Light" })).toBeInTheDocument();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Night Light" }));
    });
    await waitFor(() =>
      expect(window.switchBotBridge.executeScene).toHaveBeenCalledWith("bedtime")
    );
  });

  it.each([
    ["#123456", "18:52:86"],
    ["18:52:86", "18:52:86"],
  ])("converts valid RGBICWW Strip Light color %s to the API value", async (input, expected) => {
    const strip: AnyDevice = {
      ...mockDevice,
      deviceId: "rgbicww-strip",
      deviceType: "RGBICWW Strip Light",
    };
    await act(async () => {
      render(controls(createTestStore(), strip));
    });

    fireEvent.change(screen.getByRole("textbox", { name: "Color" }), {
      target: { value: input },
    });
    fireEvent.click(screen.getByRole("button", { name: "Color" }));

    expect(mockSendDeviceCommand).toHaveBeenCalledWith({
      deviceId: strip.deviceId,
      command: "setColor",
      parameter: expected,
      commandType: COMMAND_TYPE_COMMAND,
    });
  });

  it.each(["#12345G", "256:0:0", "1:2"])(
    "rejects invalid RGBICWW Strip Light color %s",
    async (input) => {
      const strip: AnyDevice = {
        ...mockDevice,
        deviceId: "rgbicww-strip",
        deviceType: "RGBICWW Strip Light",
      };
      await act(async () => {
        render(controls(createTestStore(), strip));
        await Promise.resolve();
      });

      fireEvent.change(screen.getByRole("textbox", { name: "Color" }), {
        target: { value: input },
      });
      fireEvent.click(screen.getByRole("button", { name: "Color" }));

      expect(mockSendDeviceCommand).not.toHaveBeenCalled();
      expect(screen.getByRole("textbox", { name: "Color" })).toHaveAttribute("aria-invalid", "true");
    }
  );

  it("converts RGBICWW Ceiling Light color input to the API value", async () => {
    const ceiling: AnyDevice = {
      ...mockDevice,
      deviceId: "rgbicww-ceiling",
      deviceType: "RGBICWW Ceiling Light",
    };
    await act(async () => {
      render(controls(createTestStore(), ceiling));
    });

    fireEvent.change(screen.getByRole("textbox", { name: "Color Light RGB" }), {
      target: { value: "#123456" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Color Light RGB" }));

    expect(mockSendDeviceCommand).toHaveBeenCalledWith({
      deviceId: ceiling.deviceId,
      command: "setColorLightRGB",
      parameter: "18:52:86",
      commandType: COMMAND_TYPE_COMMAND,
    });
  });

  it.each(["Plug Mini (JP)", "Plug Mini"])("limits toggle to supported plugs and confirms it for %s", async model => {
    const store = createTestStore();
    const renderPlug = (deviceType: string) => <Provider store={store}>
      <DeviceControls device={{ ...mockDevice, deviceType }} confirmOnOffPressActions />
    </Provider>;
    const view = render(renderPlug("Plug"));
    expect(screen.queryByRole("button", { name: "Toggle" })).toBeNull();
    view.rerender(renderPlug(model));
    fireEvent.click(screen.getByRole("button", { name: "Toggle" }));
    expect(mockSendDeviceCommand).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await act(async () => {});
    expect(mockSendDeviceCommand).not.toHaveBeenCalled();
  });

  it("keeps Lock Vision locking controls and routes passcode changes through confirmation", async () => {
    const lockVision: AnyDevice = {
      ...mockDevice,
      deviceId: "lock-vision-id",
      deviceType: "Lock Vision",
    };
    const store = createTestStore();
    render(controls(store, lockVision));
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByRole("button", { name: "Lock" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Unlock" })).toBeInTheDocument();
    const createButton = screen.getByRole("button", { name: "Create Key" });
    const passcodeInput = screen.getByRole("textbox", { name: "Create Key" });
    expect(passcodeInput).toHaveValue("");
    expect(window.electronStore.get).not.toHaveBeenCalled();

    fireEvent.change(passcodeInput, {
      target: { value: '{"name":"Guest","type":"permanent","password":"654321"}' },
    });
    fireEvent.click(createButton);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Test Device: Create Key")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    expect(mockSendDeviceCommand).not.toHaveBeenCalled();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
      await commandPromise;
    });
    expect(mockSendDeviceCommand).toHaveBeenCalledWith({
      deviceId: lockVision.deviceId,
      command: "createKey",
      parameter: { name: "Guest", type: "permanent", password: "654321" },
      commandType: COMMAND_TYPE_COMMAND,
    });
  });

  it("keeps a pending confirmation bound to the device that opened it", async () => {
    const store = createTestStore();
    const view = render(controls(store, mockDevice, true));
    fireEvent.click(screen.getByRole("button", { name: "Turn On" }));
    expect(screen.getByRole("dialog")).toBeInTheDocument();

    const nextDevice = { ...mockDevice, deviceId: "next-device-id", deviceName: "Next Device" };
    view.rerender(controls(store, nextDevice, true));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockSendDeviceCommand).not.toHaveBeenCalled();
  });

  it("blocks duplicate commands while pending, then allows retry after failure", async () => {
    let rejectFirstCommand!: (error: Error) => void;
    commandPromise = new Promise((_, reject) => { rejectFirstCommand = reject; });
    const store = createTestStore();
    render(controls(store, mockDevice, false));
    const turnOnButton = screen.getByRole("button", { name: "Turn On" });

    fireEvent.click(turnOnButton);
    expect(turnOnButton).toBeDisabled();
    fireEvent.click(turnOnButton);
    expect(mockSendDeviceCommand).toHaveBeenCalledTimes(1);

    await act(async () => {
      rejectFirstCommand(new Error("offline"));
      await commandPromise.catch(() => undefined);
    });
    commandPromise = Promise.resolve();
    expect(turnOnButton).toBeEnabled();

    await act(async () => {
      fireEvent.click(turnOnButton);
      await commandPromise;
    });
    expect(mockSendDeviceCommand).toHaveBeenCalledTimes(2);
  });
});
