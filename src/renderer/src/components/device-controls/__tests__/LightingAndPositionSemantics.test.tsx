import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { DynamicControls } from "../DynamicControls";
import { CurtainControls } from "../CurtainControls";
import {
  findDeviceDefinition,
  findRemoteDefinition,
  getStatusFieldsForDevice,
} from "../../../deviceDefinitions";
import { translate } from "../../../i18n";

jest.mock("../../../useTranslation", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

const effectModels = [
  "RGBICWW Floor Lamp",
  "RGBIC Neon Rope Light",
  "RGBIC Neon Wire Rope Light",
  "RGBICWW Strip Light",
  "RGBICWW Light Bars",
  "Permanent Outdoor Lights",
  "RGBICWW Ceiling Light",
] as const;

const renderDynamic = async (deviceType: string) => {
  const sendCommand = jest.fn();
  const device = {
    deviceId: `effect-test-${deviceType}`,
    deviceName: "Test device",
    deviceType,
    enableCloudService: true,
    hubDeviceId: "test-hub",
  };
  await act(async () => {
    render(<DynamicControls device={device} sendCommand={sendCommand} controlsDisabled={false} />);
    await Promise.resolve();
  });
  return sendCommand;
};

beforeEach(() => {
  (window.electronStore.get as jest.Mock).mockReset().mockResolvedValue(undefined);
  (window.electronStore.set as jest.Mock).mockReset().mockResolvedValue({ success: true });
  (window.electronStore.delete as jest.Mock).mockReset().mockResolvedValue({ success: true });
});

it.each(effectModels)("offers the official effect IDs and preserves the JSON command shape for %s", model => {
  const command = findDeviceDefinition(model)?.commands?.find(item => item.command === "setLightEffect");
  expect(command?.parameter?.type).toBe("enum");
  if (command?.parameter?.type !== "enum") throw new Error("Expected light effect options");
  expect(command.parameter.options.map(option => option.value)).toEqual(
    Array.from({ length: 26 }, (_, index) => index)
  );
  for (const option of command.parameter.options) {
    expect(command.parameter.mapValue?.(option.value)).toEqual({ effectId: option.value });
    expect(translate("ja", option.label)).toContain(String(option.value));
  }
  expect(command.parameter.defaultValue).toBe(model === "RGBICWW Floor Lamp" ? 0 : undefined);
});

it("requires a selected effect on text-parameter models and sends the selected ID as an object", async () => {
  const sendCommand = await renderDynamic("RGBICWW Strip Light");
  fireEvent.click(screen.getByRole("button", { name: "Light Effect" }));
  expect(sendCommand).not.toHaveBeenCalled();
  expect(screen.getByText("Choose a valid option.")).toBeInTheDocument();

  fireEvent.mouseDown(screen.getByRole("combobox", { name: "Light Effect" }));
  fireEvent.click(screen.getByRole("option", { name: /Light Effect 22: Sunrise/ }));
  fireEvent.click(screen.getByRole("button", { name: "Light Effect" }));
  expect(sendCommand).toHaveBeenCalledTimes(1);
  expect(sendCommand).toHaveBeenCalledWith("setLightEffect", { effectId: 22 }, "command", false);
});

it("sends the existing floor-lamp default as effect zero", async () => {
  const sendCommand = await renderDynamic("RGBICWW Floor Lamp");
  fireEvent.click(screen.getByRole("button", { name: "Light Effect" }));
  expect(sendCommand).toHaveBeenCalledWith("setLightEffect", { effectId: 0 }, "command", false);
});

it.each([true, false])("waits for a pending floor lamp restore and keeps early edits (edited: %s)", async edited => {
  let finish!: (value: unknown) => void;
  (window.electronStore.get as jest.Mock)
    .mockRejectedValueOnce(new Error("Transient read failure"))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const send = await renderDynamic("RGBICWW Floor Lamp");
  const apply = screen.getByRole("button", { name: "Light Effect" });
  expect(apply).toBeDisabled();
  fireEvent.click(apply);
  if (edited) {
    fireEvent.mouseDown(screen.getByRole("combobox", { name: "Light Effect" }));
    fireEvent.click(screen.getByRole("option", { name: /Light Effect 3: Party/ }));
  }
  await act(async () => finish({ setLightEffect: 22 }));
  expect(send).not.toHaveBeenCalled();
  expect(apply).toBeEnabled();
  expect(screen.getByRole("combobox", { name: "Light Effect" })).toHaveTextContent(edited ? "Party" : "Sunrise");
  fireEvent.click(apply);
  expect(send).toHaveBeenCalledWith("setLightEffect", { effectId: edited ? 3 : 22 }, "command", false);
});

it("warns after repeated storage failures and does not overwrite unread settings", async () => {
  const error = jest.spyOn(console, "error").mockImplementation(() => {});
  try {
    (window.electronStore.get as jest.Mock).mockRejectedValue(new Error("Storage unavailable"));
    const send = await renderDynamic("RGBICWW Floor Lamp");
    expect(screen.getByRole("alert")).toHaveTextContent("Saved settings could not be loaded");
    expect(send).not.toHaveBeenCalled();
    const apply = screen.getByRole("button", { name: "Light Effect" });
    expect(apply).toBeEnabled();
    fireEvent.click(apply);
    expect(send).toHaveBeenCalledWith("setLightEffect", { effectId: 0 }, "command", false);
    expect(window.electronStore.set).not.toHaveBeenCalled();
  } finally {
    error.mockRestore();
  }
});

it("restores a saved pre-enum light effect and sends the same effect ID", async () => {
  (window.electronStore.get as jest.Mock).mockImplementation(async (key: string) =>
    key.endsWith(".dynamicControls") ? { setLightEffect: '{"effectId":22}' } : undefined
  );
  const sendCommand = await renderDynamic("RGBICWW Strip Light");
  fireEvent.click(screen.getByRole("button", { name: "Light Effect" }));
  expect(sendCommand).toHaveBeenCalledWith("setLightEffect", { effectId: 22 }, "command", false);
});

it.each([
  ["Curtain3", "Fully open (0%)", "Fully closed (100%)"],
  ["Roller Shade", "Fully open (0%)", "Fully closed (100%)"],
  ["Relay Switch 2PM", "Fully open (0%)", "Fully closed (100%)"],
  ["Blind Tilt", "Fully closed (0%)", "Fully open (100%)"],
] as const)("labels the endpoint meaning for %s status values", (model, atZero, atHundred) => {
  const position = getStatusFieldsForDevice(model).find(field =>
    field.key === "position" || field.key === "slidePosition"
  );
  expect(position?.formatter?.(0)).toBe(atZero);
  expect(position?.formatter?.(100)).toBe(atHundred);
  expect(position?.formatter?.(50)).toBe("50%");
  expect(translate("ja", atZero)).toMatch(/全開|全閉/);
  expect(translate("ja", atHundred)).toMatch(/全開|全閉/);
});

it("explains curtain position endpoints without changing the encoded command", async () => {
  const sendCommand = jest.fn();
  const device = {
    deviceId: "curtain-position-test",
    deviceName: "Test curtain",
    deviceType: "Curtain3",
    enableCloudService: true,
    hubDeviceId: "test-hub",
  };
  await act(async () => {
    render(<CurtainControls device={device} sendCommand={sendCommand} controlsDisabled={false} />);
    await Promise.resolve();
  });
  expect(screen.getByText("Position 0 is fully open and 100 is fully closed.")).toBeInTheDocument();
  fireEvent.change(screen.getByRole("slider", { name: "Curtain position" }), { target: { value: "25" } });
  expect(sendCommand).toHaveBeenCalledWith("setPosition", "0,ff,25");
});

it.each(["Roller Shade", "Relay Switch 2PM"] as const)(
  "shows position endpoints and preserves the numeric setPosition value for %s",
  async model => {
    const sendCommand = await renderDynamic(model);
    expect(screen.getByText("Position 0 is fully open and 100 is fully closed.")).toBeInTheDocument();
    fireEvent.change(screen.getByRole("slider", { name: "Set Position" }), { target: { value: "37" } });
    fireEvent.click(screen.getByRole("button", { name: "Set Position" }));
    expect(sendCommand).toHaveBeenCalledWith("setPosition", 37, "command", false);
  }
);

it.each(["speaker", "dvd"])("names the setMute infrared command as a toggle for %s", type => {
  const button = findRemoteDefinition(type)?.buttons?.find(item => item.command === "setMute");
  expect(button?.label).toBe("Toggle Mute");
  expect(translate("ja", button?.label ?? "")).toBe("消音を切り替え");
});

it("translates the position explanations and Blind Tilt input format", () => {
  expect(translate("ja", "Position 0 is fully open and 100 is fully closed.")).toBe("位置0%が全開、100%が全閉");
  expect(translate("ja", "direction: up/down, position 0-100 (multiple of 2); 0 fully closed, 100 fully open"))
    .toBe("directionはupまたはdown、positionは0〜100の偶数（0%が全閉、100%が全開）");
});

it("formats RGBICWW ceiling sliders with API units and preserves range values", async () => {
  const ceiling = findDeviceDefinition("RGBICWW Ceiling Light");
  expect(ceiling?.commands?.find(item => item.command === "setMainLightBrightness")?.parameter).toMatchObject({ unit: "%", min: 1, max: 100 });
  expect(ceiling?.commands?.find(item => item.command === "setMainLightColorTemp")?.parameter).toMatchObject({ unit: "K", min: 2700, max: 6500 });
  expect(ceiling?.commands?.find(item => item.command === "setColorLightBrightness")?.parameter).toMatchObject({ unit: "%", min: 1, max: 100 });
  const sendCommand = await renderDynamic("RGBICWW Ceiling Light");
  expect(screen.getByText("Main Light Brightness (1–100%)")).toBeInTheDocument();
  expect(screen.getByText("Main Light Color Temperature (2700–6500K)")).toBeInTheDocument();
  expect(screen.getByText("Color Light Brightness (1–100%)")).toBeInTheDocument();
  fireEvent.change(screen.getByRole("slider", { name: "Main Light Brightness" }), { target: { value: "64" } });
  expect(sendCommand).toHaveBeenCalledTimes(1);
  expect(sendCommand).toHaveBeenCalledWith("setMainLightBrightness", 64);
});

it("renders the partial state as a translatable lighting state", () => {
  const power = getStatusFieldsForDevice("RGBICWW Ceiling Light").find(field => field.key === "power");
  expect(power?.formatter?.("partial")).toBe("Partially on");
  expect(translate("ja", "Partially on")).toBe("一部点灯");
});
