import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { createTheme, ThemeProvider } from "@mui/material/styles";
import scenes from "../../store/slices/sceneSlice";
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

  const createTestStore = () =>
    configureStore({
      reducer: {
        settings: () => ({
          apiToken: "token",
          apiSecret: "secret",
          isTokenValidated: true,
        }),
        scenes,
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

  it.each([
    ["AI Art Frame", "random", "Delete a random image", "Confirm random image deletion"],
    ["AI Art Frame", "newest", "Delete the newest image", "Confirm newest image deletion"],
    ["AI Art Frame", "oldest", "Delete the oldest image", "Confirm oldest image deletion"],
    ["AI Art Frame 2", "random", "Delete a random image", "Confirm random image deletion"],
    ["AI Art Frame 2", "newest", "Delete the newest image", "Confirm newest image deletion"],
    ["AI Art Frame 2", "oldest", "Delete the oldest image", "Confirm oldest image deletion"],
  ])("shows the deletion scope and sends the documented %s parameter %s only after confirmation", async (deviceType, parameter, optionLabel, confirmation) => {
    const frame = { ...mockDevice, deviceType };
    await act(async () => { render(controls(createTestStore(), frame)); });
    const select = screen.getByRole("combobox", { name: "Delete Image" });
    fireEvent.mouseDown(select);
    fireEvent.click(await screen.findByRole("option", { name: optionLabel }));
    fireEvent.click(screen.getByRole("button", { name: "Delete Image" }));

    expect(screen.getByText(`${frame.deviceName}: ${confirmation}`)).toBeInTheDocument();
    expect(mockSendDeviceCommand).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
      await commandPromise;
    });
    expect(mockSendDeviceCommand).toHaveBeenCalledWith({
      deviceId: frame.deviceId,
      command: "deleteImage",
      parameter,
      commandType: COMMAND_TYPE_COMMAND,
    });
  });

  it("keeps the Daily Station custom-page clear value empty through confirmation", async () => {
    const station = { ...mockDevice, deviceType: "WeatherStation" };
    await act(async () => { render(controls(createTestStore(), station)); });
    fireEvent.click(screen.getByRole("button", { name: "Clear custom page" }));
    expect(screen.getByText(`${station.deviceName}: Confirm custom page deletion`)).toBeInTheDocument();
    expect(mockSendDeviceCommand).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockSendDeviceCommand).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Clear custom page" }));
    expect(screen.getByText(`${station.deviceName}: Confirm custom page deletion`)).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
      await commandPromise;
    });
    expect(mockSendDeviceCommand).toHaveBeenCalledTimes(1);
    expect(mockSendDeviceCommand).toHaveBeenCalledWith({
      deviceId: station.deviceId,
      command: "customPage",
      parameter: "",
      commandType: COMMAND_TYPE_COMMAND,
    });
  });

  it.each(["WeatherStation", "Unknown device"])("confirms and preserves an empty custom page for %s", async deviceType => {
    const station = { ...mockDevice, deviceType };
    await act(async () => { render(controls(createTestStore(), station)); });
    fireEvent.change(screen.getByRole("textbox", { name: "Command name" }), {
      target: { value: "customPage" },
    });
    const parameter = screen.getByRole("textbox", { name: "Parameter" });
    expect(parameter.tagName).toBe("TEXTAREA");
    fireEvent.change(parameter, { target: { value: "   " } });
    fireEvent.click(screen.getByRole("button", { name: "Send custom command" }));
    expect(screen.getByText(/leave the parameter empty and confirm/)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mockSendDeviceCommand).not.toHaveBeenCalled();

    for (const value of ["Line one\nLine two", "A\u2028B", "A\u2029B"]) {
      fireEvent.change(parameter, { target: { value } });
      fireEvent.click(screen.getByRole("button", { name: "Send custom command" }));
      expect(parameter).toHaveAttribute("aria-invalid", "true");
      expect(screen.getByText(/leave the parameter empty and confirm/)).toBeInTheDocument();
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
      expect(mockSendDeviceCommand).not.toHaveBeenCalled();
    }

    fireEvent.change(parameter, { target: { value: "First draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Send custom command" }));

    expect(screen.getByText(`${station.deviceName}: Set custom page`)).toBeInTheDocument();
    expect(mockSendDeviceCommand).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockSendDeviceCommand).not.toHaveBeenCalled();

    fireEvent.change(parameter, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Send custom command" }));
    expect(screen.getByText(`${station.deviceName}: Confirm custom page deletion`)).toBeInTheDocument();
    expect(mockSendDeviceCommand).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
      await commandPromise;
    });

    expect(mockSendDeviceCommand).toHaveBeenCalledTimes(1);
    expect(mockSendDeviceCommand).toHaveBeenCalledWith({
      deviceId: station.deviceId,
      command: "customPage",
      parameter: "",
      commandType: COMMAND_TYPE_COMMAND,
    });
  });

  it.each([
    ["WeatherStation", "customQuote", "cancelCustom"],
    ["Kata Friends", "mode", "backHome"],
  ])("does not reuse previous input on parameterless %s commands", async (deviceType, from, to) => {
    await act(async () => { render(controls(createTestStore(), { ...mockDevice, deviceType })); });
    const name = screen.getByRole("textbox", { name: "Command name" });
    fireEvent.change(name, { target: { value: from } });
    fireEvent.change(screen.getByRole("textbox", { name: "Parameter" }), { target: { value: "previous" } });
    fireEvent.change(name, { target: { value: to } });
    expect(screen.getByRole("textbox", { name: "Parameter" })).toBeDisabled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Send custom command" })); });
    expect(mockSendDeviceCommand).toHaveBeenCalledWith(expect.objectContaining({ command: to, parameter: DEFAULT_PARAMETER }));
  });

  it.each(["customQuote", "customPage"])("does not substitute default for a blank %s on a station", async name => {
    await act(async () => { render(controls(createTestStore(), { ...mockDevice, deviceType: "WeatherStation" })); });
    fireEvent.change(screen.getByRole("textbox", { name: "Command name" }), { target: { value: name } });
    const input = screen.getByRole("textbox", { name: "Parameter" });
    expect(input).toHaveValue("");
    fireEvent.change(input, { target: { value: "default" } });
    fireEvent.click(screen.getByRole("button", { name: "Send custom command" }));
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Confirm" })); });
    expect(mockSendDeviceCommand).toHaveBeenCalledWith(expect.objectContaining({ command: name, parameter: "default" }));
  });

  it.each(["customQuote", "customPage"])("preserves line breaks entered in %s when sending a quote", async initial => {
    await act(async () => { render(controls(createTestStore(), { ...mockDevice, deviceType: "WeatherStation" })); });
    const command = screen.getByRole("textbox", { name: "Command name" });
    const value = "First line\nSecond line";
    fireEvent.change(command, { target: { value: initial } });
    fireEvent.change(screen.getByRole("textbox", { name: "Parameter" }), { target: { value } });
    fireEvent.change(command, { target: { value: "customQuote" } });
    expect(screen.getByRole("textbox", { name: "Parameter" })).toHaveValue(value);
    fireEvent.click(screen.getByRole("button", { name: "Send custom command" }));
    expect(mockSendDeviceCommand).not.toHaveBeenCalled();
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Confirm" })); });
    expect(mockSendDeviceCommand).toHaveBeenCalledWith(expect.objectContaining({ command: "customQuote", parameter: value }));
  });

  it.each([
    ["Air Purifier PM2.5", "setMode", '{"mode":3}', { mode: 3 }],
    ["RGBICWW Strip Light", "setLightEffect", '{"effectId":22}', { effectId: 22 }],
    ["RGBICWW Strip Light", "setLightEffect", "0", { effectId: 0 }],
    ["Robot Vacuum Cleaner S30", "selfClean", "4", 4],
    ["Robot Vacuum Cleaner S10", "selfClean", "3", 3],
    ["Robot Vacuum Cleaner S30", "setVolume", "0", 0],
    ["Robot Vacuum Cleaner S1", "PowLevel", "3", 3],
    ["Smart Radiator Thermostat", "setManualModeTemperature", "21", 21],
    ["Smart Radiator Thermostat", "setMode", "0", 0],
    ["RGBICWW Strip Light", "setColor", "#123456", "18:52:86"],
    ["RGBICWW Strip Light", "setColor", "0:255:0", "0:255:0"],
    ["Humidifier", "setMode", "101", "101"],
    ["Humidifier", "setMode", "auto", "auto"],
    ["Humidifier", "setMode", "55", 55],
    ["Roller Shade", "setPosition", "37", 37],
    ["Relay Switch 2PM", "setPosition", "37", 37],
    ["Curtain", "setPosition", "25", "0,ff,25"],
    ...["0", "1", "ff"].flatMap(mode => [0, 25, 100].map(position => {
      const value = `0,${mode},${position}`;
      return ["Curtain", "setPosition", value, value] as const;
    })),
    ["RGBICWW Floor Lamp", "setColor", "#123456", "18:52:86"],
    ["Relay Switch 2PM", "setMode", "2;3", "2;3"],
    ["Blind Tilt", "setPosition", "up;60", "up;60"],
    ["Smart Fan", "setAllStatus", "on,2,4,120", "on,2,4,120"],
    ["Unknown device", "customAction", '{"value":1}', '{"value":1}'],
  ] as const)("uses the API parameter type for a manually entered %s command", async (deviceType, name, input, expected) => {
    await act(async () => { render(controls(createTestStore(), { ...mockDevice, deviceType })); });
    fireEvent.change(screen.getByRole("textbox", { name: "Command name" }), { target: { value: name } });
    const parameter = screen.getByRole("textbox", { name: "Parameter" });
    if (deviceType === "Air Purifier PM2.5" || name === "setLightEffect") {
      const invalid = name === "setLightEffect"
        ? ["{", "26", '{"effectId":null}', '{"effectId":"22"}', '{"effectId":4,"extra":true}']
        : ["{", "3", '{"mode":5}'];
      for (const value of invalid) {
        fireEvent.change(parameter, { target: { value } });
        fireEvent.click(screen.getByRole("button", { name: "Send custom command" }));
        expect(mockSendDeviceCommand).not.toHaveBeenCalled();
      }
    }
    fireEvent.change(parameter, { target: { value: input } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Send custom command" })); });
    expect(mockSendDeviceCommand).toHaveBeenCalledTimes(1);
    expect(mockSendDeviceCommand).toHaveBeenCalledWith(expect.objectContaining({ command: name, parameter: expected }));
  });

  it("validates custom Humidifier2 setMode JSON and sends the documented object", async () => {
    const store = createTestStore();
    render(controls(store, { ...mockDevice, deviceType: "Humidifier2" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Command name" }), { target: { value: "setMode" } });
    const parameter = screen.getByRole("textbox", { name: "Parameter" });

    for (const value of [
      "{",
      '{"mode":0,"targetHumidify":60}',
      '{"mode":9,"targetHumidify":60}',
      '{"mode":5,"targetHumidify":-1}',
      '{"mode":5,"targetHumidify":101}',
      '{"mode":5,"targetHumidify":"60"}',
      '{"mode":5}',
      '{"mode":5,"targetHumidify":60,"extra":true}',
    ]) {
      fireEvent.change(parameter, { target: { value } });
      fireEvent.click(screen.getByRole("button", { name: "Send custom command" }));
      expect(mockSendDeviceCommand).not.toHaveBeenCalled();
      expect(screen.getByText("Enter a valid JSON command parameter.")).toBeInTheDocument();
    }

    fireEvent.change(parameter, { target: { value: '{"mode":5,"targetHumidify":62}' } });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Send custom command" })); });
    expect(mockSendDeviceCommand).toHaveBeenCalledWith(expect.objectContaining({
      command: "setMode",
      parameter: { mode: 5, targetHumidify: 62 },
    }));
  });

  it.each([
    ["Robot Vacuum Cleaner S10", "selfClean", "4"],
    ["Robot Vacuum Cleaner S30", "selfClean", "5"],
    ["Robot Vacuum Cleaner S30", "setVolume", ""],
    ["Robot Vacuum Cleaner S30", "setVolume", "101"],
    ["Robot Vacuum Cleaner S1", "PowLevel", "1.5"],
    ["Robot Vacuum Cleaner S1", "PowLevel", "3.0000000000000001"],
    ["Smart Radiator Thermostat", "setManualModeTemperature", "3"],
  ])("blocks invalid numeric inputs for %s %s (%s)", async (deviceType, command, value) => {
    await act(async () => { render(controls(createTestStore(), { ...mockDevice, deviceType })); });
    fireEvent.change(screen.getByRole("textbox", { name: "Command name" }), { target: { value: command } });
    fireEvent.change(screen.getByRole("textbox", { name: "Parameter" }), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "Send custom command" }));
    expect(mockSendDeviceCommand).not.toHaveBeenCalled();
  });

  it.each([
    ["Curtain", "setPosition", "0,2,25"],
    ["Curtain", "setPosition", "0,1,101"],
    ["RGBICWW Floor Lamp", "setColor", "256:0:0"],
    ["Humidifier", "setMode", "104"],
    ["Roller Shade", "setPosition", "101"],
    ["Relay Switch 2PM", "setPosition", "101"],
    ["Smart Radiator Thermostat", "setMode", "6"],
    ["Relay Switch 2PM", "setMode", "3;1"],
    ["Smart Fan", "setAllStatus", "on,9,9,999"],
  ])("blocks out-of-spec custom input for %s %s (%s)", async (deviceType, command, value) => {
    await act(async () => { render(controls(createTestStore(), { ...mockDevice, deviceType })); });
    fireEvent.change(screen.getByRole("textbox", { name: "Command name" }), { target: { value: command } });
    fireEvent.change(screen.getByRole("textbox", { name: "Parameter" }), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "Send custom command" }));
    expect(mockSendDeviceCommand).not.toHaveBeenCalled();
  });

  it("sends only the visible line after changing from a quote to an ordinary command", async () => {
    await act(async () => { render(controls(createTestStore(), { ...mockDevice, deviceType: "Unknown device" })); });
    const command = screen.getByRole("textbox", { name: "Command name" });
    fireEvent.change(command, { target: { value: "customQuote" } });
    fireEvent.change(screen.getByRole("textbox", { name: "Parameter" }), { target: { value: "1;0\n" } });
    fireEvent.change(command, { target: { value: "setMode" } });
    const parameter = screen.getByRole("textbox", { name: "Parameter" });
    expect(parameter.tagName).toBe("INPUT");
    expect(parameter).toHaveValue("1;0");
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Send custom command" })); });
    expect(mockSendDeviceCommand).toHaveBeenCalledWith(expect.objectContaining({ command: "setMode", parameter: "1;0" }));
  });

  it.each(["AI Art Frame", "Unknown device"])("rejects invalid custom image deletion targets on %s", async deviceType => {
    const frame = { ...mockDevice, deviceType };
    await act(async () => { render(controls(createTestStore(), frame)); });
    fireEvent.change(screen.getByRole("textbox", { name: "Command name" }), {
      target: { value: "deleteImage" },
    });
    const parameter = screen.getByRole("textbox", { name: "Parameter" });
    fireEvent.change(parameter, { target: { value: "not-a-target" } });
    fireEvent.click(screen.getByRole("button", { name: "Send custom command" }));

    expect(screen.getByText("Enter one of random / newest / oldest.")).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(mockSendDeviceCommand).not.toHaveBeenCalled();

    fireEvent.change(parameter, { target: { value: "random" } });
    fireEvent.click(screen.getByRole("button", { name: "Send custom command" }));
    expect(screen.getByText(`${frame.deviceName}: Confirm random image deletion`)).toBeInTheDocument();
    expect(mockSendDeviceCommand).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(mockSendDeviceCommand).not.toHaveBeenCalled();

    fireEvent.change(parameter, { target: { value: "newest" } });
    fireEvent.click(screen.getByRole("button", { name: "Send custom command" }));
    expect(screen.getByText(`${frame.deviceName}: Confirm newest image deletion`)).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
      await commandPromise;
    });

    expect(mockSendDeviceCommand).toHaveBeenCalledTimes(1);
    expect(mockSendDeviceCommand).toHaveBeenCalledWith({
      deviceId: frame.deviceId,
      command: "deleteImage",
      parameter: "newest",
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

  it.each([
    "RGBICWW Strip Light", "RGBICWW Strip", "RGBIC Neon Rope Light", "RGBIC Neon Wire Rope Light",
    "Permanent Outdoor Lights", "RGBICWW Light Bars", "RGBICWW Ceiling Light",
  ])("uses the compact power row and commits brightness directly for %s", async deviceType => {
    const ceiling = deviceType === "RGBICWW Ceiling Light";
    const label = ceiling ? "Main Light Brightness" : "Brightness";
    await act(async () => { render(controls(createTestStore(), { ...mockDevice, deviceType }, false)); });
    const row = screen.getByRole("button", { name: "On" }).parentElement;
    expect(screen.getByRole("button", { name: "Off" }).parentElement).toBe(row);
    expect(screen.getByRole("button", { name: "Toggle" }).parentElement).toBe(row);
    expect(screen.queryByRole("button", { name: "Turn On" })).toBeNull();
    expect(screen.queryByRole("button", { name: label })).toBeNull();
    expect(screen.getByRole("button", { name: "Light Effect" })).toBeEnabled();
    await act(async () => {
      fireEvent.change(screen.getByRole("slider", { name: label }), { target: { value: "43" } });
    });
    expect(mockSendDeviceCommand).toHaveBeenCalledTimes(1);
    expect(mockSendDeviceCommand).toHaveBeenCalledWith(expect.objectContaining({
      command: ceiling ? "setMainLightBrightness" : "setBrightness", parameter: 43,
    }));
  });

  it("keeps newer strip drafts and sends temperature and effects with the original parameters", async () => {
    (window.electronStore.get as jest.Mock).mockImplementation(async (key: string) =>
      key.endsWith(".dynamicControls")
        ? { setBrightness: 47, setColorTemperature: 3600, setColor: "18:52:86", setLightEffect: '{"effectId":3}' }
        : { brightness: 22 }
    );
    await act(async () => { render(controls(createTestStore(), { ...mockDevice, deviceType: "RGBICWW Strip Light" })); });
    expect(screen.getByRole("slider", { name: "Brightness" })).toHaveValue("47");
    expect(screen.getByDisplayValue("18:52:86")).toBeInTheDocument();
    const temperature = screen.getByRole("slider", { name: "Color Temperature" });
    expect(temperature).toHaveValue("3600");
    expect(mockSendDeviceCommand).not.toHaveBeenCalled();
    await act(async () => { fireEvent.change(temperature, { target: { value: "3700" } }); });
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Light Effect" })); });
    expect(mockSendDeviceCommand.mock.calls.map(([payload]) => payload)).toEqual([
      expect.objectContaining({ command: "setColorTemperature", parameter: 3700 }),
      expect.objectContaining({ command: "setLightEffect", parameter: { effectId: 3 } }),
    ]);
  });

  it("restores the RGBICWW Ceiling Light scene controls without hiding model controls", async () => {
    const ceiling: AnyDevice = {
      ...mockDevice,
      deviceId: "rgbicww-ceiling",
      deviceType: "RGBICWW Ceiling Light",
    };
    const store = createTestStore();
    (window.electronStore.set as jest.Mock).mockReset().mockResolvedValue({ success: true });
    (window.switchBotBridge.getScenes as jest.Mock).mockResolvedValue({
      success: true,
      data: { statusCode: 100, body: [{ sceneId: "bedtime", sceneName: "Bedtime" }] },
    });
    (window.switchBotBridge.executeScene as jest.Mock).mockClear();

    await act(async () => {
      render(controls(store, ceiling));
    });

    expect(await screen.findByRole("button", { name: "Night Light" })).toBeInTheDocument();
    const selection = screen.getByRole("combobox", { name: "Assign scene" });
    fireEvent.mouseDown(selection);
    fireEvent.click(await screen.findByRole("option", { name: "Bedtime" }));
    fireEvent.click(screen.getByRole("button", { name: "Save assignment" }));
    expect(window.electronStore.set).toHaveBeenCalledWith("nightLightSceneAssignments", {
      [ceiling.deviceId]: "bedtime",
    });
    expect(selection).toHaveTextContent("Bedtime");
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

    fireEvent.change(screen.getByRole("textbox", { name: "Color (#RRGGBB)" }), {
      target: { value: input },
    });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));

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

      fireEvent.change(screen.getByRole("textbox", { name: "Color (#RRGGBB)" }), {
        target: { value: input },
      });
      fireEvent.click(screen.getByRole("button", { name: "Apply" }));

      expect(mockSendDeviceCommand).not.toHaveBeenCalled();
      expect(screen.getByRole("textbox", { name: "Color (#RRGGBB)" })).toHaveAttribute("aria-invalid", "true");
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
    await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Color Light RGB" })); });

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

  it("keeps the command-specific confirmation text visible while the dialog closes", async () => {
    const store = createTestStore();
    render(controls(store, mockDevice, true));
    fireEvent.click(screen.getByRole("button", { name: "Turn On" }));
    expect(screen.getByText("Test Device: Confirm turn on")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.getByText("Test Device: Confirm turn on")).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByText("Test Device: Confirm turn on")).not.toBeInTheDocument();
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
