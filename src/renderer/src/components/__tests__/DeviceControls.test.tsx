import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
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

const mockSendDeviceCommand = jest.fn((payload: unknown) => ({
  type: "devices/sendCommand",
  payload,
}));
const mockClearDeviceCommandError = jest.fn((deviceId: string) => ({
  type: "devices/clearDeviceCommandError",
  payload: deviceId,
}));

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
  clearDeviceCommandError: (deviceId: string) =>
    mockClearDeviceCommandError(deviceId),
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

  const createTestStore = () =>
    configureStore({
      reducer: {
        settings: () => ({
          apiToken: "token",
          apiSecret: "secret",
          isTokenValidated: true,
        }),
        scenes: () => ({
          scenes: [],
          isLoading: false,
          error: null,
          executingById: {},
          executionErrorById: {},
          lastFetched: null,
          lastExecutedSceneId: null,
          sceneOrder: [],
          sceneOrderLoaded: false,
          nightLightSceneMap: {},
          nightLightScenesLoaded: false,
        }),
      },
    });

  const renderControls = (store: ReturnType<typeof createTestStore>, device = mockDevice) =>
    render(
      <Provider store={store}>
        <ThemeProvider theme={testTheme}>
          <DeviceControls device={device} />
        </ThemeProvider>
      </Provider>
    );

  beforeEach(() => {
    mockSendDeviceCommand.mockClear();
    mockClearDeviceCommandError.mockClear();
    (window.electronStore.get as jest.Mock).mockReset().mockResolvedValue(undefined);
  });

  it("sends turn-on command payload using command constants", () => {
    const store = createTestStore();

    render(
      <Provider store={store}>
        <ThemeProvider theme={testTheme}>
          <DeviceControls device={mockDevice} confirmOnOffPressActions={false} />
        </ThemeProvider>
      </Provider>
    );

    fireEvent.click(screen.getByRole("button", { name: "Turn On" }));

    expect(mockClearDeviceCommandError).toHaveBeenCalledWith(mockDevice.deviceId);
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

    renderControls(store);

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
    act(() => {
      confirmButton.click();
      confirmButton.click();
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

    renderControls(store);

    await act(async () => { await Promise.resolve(); });
    fireEvent.click(screen.getByRole("button", { name: "Turn On" }));

    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(mockSendDeviceCommand).not.toHaveBeenCalled();
  });

  it("limits toggle to supported plugs and applies their confirmation preference", async () => {
    const store = createTestStore();
    const renderPlug = (deviceType: string) => <Provider store={store}>
      <DeviceControls device={{ ...mockDevice, deviceType }} confirmOnOffPressActions />
    </Provider>;
    const view = render(renderPlug("Plug"));
    expect(screen.queryByRole("button", { name: "Toggle" })).toBeNull();
    view.rerender(renderPlug("Plug Mini (JP)"));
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
    renderControls(store, lockVision);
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

    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(mockSendDeviceCommand).toHaveBeenCalledWith({
      deviceId: lockVision.deviceId,
      command: "createKey",
      parameter: { name: "Guest", type: "permanent", password: "654321" },
      commandType: COMMAND_TYPE_COMMAND,
    });
  });
});
