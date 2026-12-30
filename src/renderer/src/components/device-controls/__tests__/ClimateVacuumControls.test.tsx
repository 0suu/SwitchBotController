import { act, fireEvent, render, screen } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import type { AnyDevice } from "../../../../../api/types";
import settings, { setLanguage } from "../../../store/slices/settingsSlice";
import devices from "../../../store/slices/deviceSlice";
import scenes from "../../../store/slices/sceneSlice";
import { findDeviceDefinition, getCommandOptions, getStatusFieldsForDevice } from "../../../deviceDefinitions";
import { translate } from "../../../i18n";
import { DynamicControls } from "../DynamicControls";
import { VacuumControls } from "../VacuumControls";

const device = (deviceType: string): AnyDevice => ({
  deviceId: "device-test",
  deviceName: "Test device",
  deviceType,
  enableCloudService: true,
  hubDeviceId: "test-hub",
});

async function renderControls(deviceType: string, language: "en" | "ja" = "en") {
  const store = configureStore({ reducer: { settings, devices, scenes } });
  store.dispatch(setLanguage(language));
  const sendCommand = jest.fn();
  await act(async () => {
    render(
      <Provider store={store}>
        <DynamicControls device={device(deviceType)} sendCommand={sendCommand} controlsDisabled={false} />
      </Provider>
    );
  });
  return sendCommand;
}

async function renderVacuumControls(deviceType: string, language: "en" | "ja" = "en") {
  const store = configureStore({ reducer: { settings, devices, scenes } });
  store.dispatch(setLanguage(language));
  const sendCommand = jest.fn();
  await act(async () => {
    render(
      <Provider store={store}>
        <VacuumControls device={device(deviceType)} sendCommand={sendCommand} controlsDisabled={false} />
      </Provider>
    );
  });
  return sendCommand;
}

function format(type: string, key: string, value: unknown, language: "en" | "ja" = "ja") {
  const field = getStatusFieldsForDevice(type).find(item => item.key === key);
  const formatted = field?.formatter?.(value);
  return formatted == null ? undefined : translate(language, String(formatted));
}

beforeEach(() => {
  (window.electronStore.get as jest.Mock).mockReset().mockResolvedValue(undefined);
  (window.electronStore.set as jest.Mock).mockReset().mockResolvedValue({ success: true });
  (window.electronStore.delete as jest.Mock).mockReset().mockResolvedValue({ success: true });
});

it("labels the original humidifier sound and water fields according to the API meanings", () => {
  expect(format("Humidifier", "sound", true)).toBe("オン");
  expect(format("Humidifier", "sound", false)).toBe("オフ");
  expect(translate("ja", getStatusFieldsForDevice("Humidifier").find(item => item.key === "sound")!.label!))
    .toBe("消音");
  expect(format("Humidifier", "lackWater", true)).toBe("空");
  expect(format("Humidifier", "lackWater", false)).toBe("水あり");
  expect(format("Humidifier", "lackWater", undefined)).toBeUndefined();
});

it("shows Japanese air-purifier modes while preserving the API mode and lock values", async () => {
  const send = await renderControls("Air Purifier PM2.5");
  const mode = screen.getByRole("textbox", { name: "Set Mode" });
  for (const input of [3, {}, { mode: 1 }, { mode: 1, fanGear: 4 }, { mode: 3, fanGear: 1 }, { mode: "2" }, { mode: 5 }]) {
    fireEvent.change(mode, { target: { value: JSON.stringify(input) } });
    fireEvent.click(screen.getByRole("button", { name: "Set Mode" }));
    expect(send).not.toHaveBeenCalled();
  }
  fireEvent.change(mode, { target: { value: '{"mode":1,"fanGear":3}' } });
  fireEvent.click(screen.getByRole("button", { name: "Set Mode" }));
  fireEvent.change(mode, { target: { value: '{"mode":3}' } });
  fireEvent.click(screen.getByRole("button", { name: "Set Mode" }));
  const childLock = screen.getByRole("combobox", { name: "Child Lock" });
  fireEvent.mouseDown(childLock);
  fireEvent.click(screen.getByRole("option", { name: "Disable" }));
  fireEvent.click(screen.getByRole("button", { name: "Child Lock" }));

  expect(send.mock.calls).toEqual([
    ["setMode", { mode: 1, fanGear: 3 }, "command", false],
    ["setMode", { mode: 3 }, "command", false],
    ["setChildLock", 0, "command", false],
  ]);
  expect(format("Air Purifier PM2.5", "mode", 3)).toBe("静音");
  expect(format("Air Purifier PM2.5", "childLock", 0)).toBe("オフ");
  const helper = findDeviceDefinition("Air Purifier PM2.5")?.commands?.find(item => item.command === "setMode")?.parameter;
  expect(helper?.type === "text" ? translate("ja", helper.helperText ?? "") : "")
    .toContain("1のときだけ fanGear を1〜3");
});

it("keeps all radiator mode values as integer API parameters and makes their meanings visible", async () => {
  const send = await renderControls("Smart Radiator Thermostat");
  const selector = screen.getByRole("combobox", { name: "Set Mode" });
  for (const [value, label, displayed] of [[0, "Radiator Schedule", "Schedule"], [1, "Radiator Manual", "Manual"], [2, "Radiator Off", "Off"], [3, "Radiator Energy Saving", "Energy saving"], [4, "Radiator Comfort", "Comfort"], [5, "Radiator Rapid Heating", "Rapid heating"]] as const) {
    fireEvent.mouseDown(selector);
    fireEvent.click(screen.getByRole("option", { name: displayed }));
    fireEvent.click(screen.getByRole("button", { name: "Set Mode" }));
    expect(send).toHaveBeenLastCalledWith("setMode", value, "command", false);
    expect(format("Smart Radiator Thermostat", "mode", value)).toBe(translate("ja", label));
  }
  const manualTemperature = screen.getByRole("slider", { name: "Set Manual Temperature" });
  expect(manualTemperature).toHaveAttribute("min", "4");
  expect(manualTemperature).toHaveAttribute("max", "35");
  fireEvent.change(manualTemperature, { target: { value: "22" } });
  fireEvent.click(screen.getByRole("button", { name: "Set Manual Temperature" }));
  expect(send).toHaveBeenLastCalledWith("setManualModeTemperature", 22, "command", false);
  expect(send).toHaveBeenCalledTimes(7);
});

it("preserves the old Smart Fan combined command format and its documented modes", async () => {
  const send = await renderControls("Smart Fan");
  expect(format("Smart Fan", "mode", 1)).toBe("標準");
  expect(format("Smart Fan", "mode", 2)).toBe("自然風");
  expect(getStatusFieldsForDevice("Smart Fan").find(item => item.key === "speed")?.label).toBe("Speed");
  expect(findDeviceDefinition("Smart Fan")?.commands?.find(item => item.command === "setAllStatus")?.parameter)
    .toMatchObject({ type: "text", placeholder: "on,1,1,60" });
  expect(screen.getByText("Power (on/off), mode (1 standard, 2 natural), fan speed (1-4), swing (0-120 degrees)"))
    .toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox", { name: "Set fan status" }), { target: { value: "on,2,4,120" } });
  fireEvent.click(screen.getByRole("button", { name: "Set fan status" }));
  expect(send).toHaveBeenCalledWith("setAllStatus", "on,2,4,120", "command", false);
});

it("shows fan2Pro modes consistently and sends the official string parameters", async () => {
  const send = await renderControls("Battery Circulator Fan 2 Pro");
  const mode = screen.getByRole("combobox", { name: "Wind Mode" });
  fireEvent.mouseDown(mode);
  fireEvent.click(screen.getByRole("option", { name: "Turbo" }));
  fireEvent.click(screen.getByRole("button", { name: "Wind Mode" }));
  const night = screen.getByRole("combobox", { name: "Nightlight" });
  fireEvent.mouseDown(night);
  fireEvent.click(screen.getByRole("option", { name: "Nightlight Dim" }));
  fireEvent.click(screen.getByRole("button", { name: "Nightlight" }));
  expect(send.mock.calls).toEqual([
    ["setWindMode", "hurricane", "command", false],
    ["setNightLightMode", "1", "command", false],
  ]);
  expect(format("Battery Circulator Fan 2 Pro", "mode", "hurricane")).toBe("ターボ");
  expect(format("Battery Circulator Fan 2 Pro", "mode", "sleep")).toBe("おやすみ");
  expect(format("Battery Circulator Fan 2 Pro", "nightStatus", "1")).toBe("暗");
  expect(format("Battery Circulator Fan 2 Pro", "mode", "custom")).toBe("カスタムモード");
  expect(format("Battery Circulator Fan 2 Pro", "chargingStatus", "uncharged")).toBe("充電していません");
});

it("uses clear nightlight labels for circulator fans without changing their command values", async () => {
  const send = await renderControls("Battery Circulator Fan");
  expect(format("Battery Circulator Fan", "nightStatus", "1")).toBe("明");
  expect(format("Battery Circulator Fan", "nightStatus", "2")).toBe("暗");
  expect(format("Battery Circulator Fan", "nightStatus", "off")).toBe("オフ");
  expect(format("Battery Circulator Fan", "mode", "baby")).toBe("赤ちゃん");
  const night = screen.getByRole("combobox", { name: "Nightlight" });
  fireEvent.mouseDown(night);
  fireEvent.click(screen.getByRole("option", { name: "Nightlight Dim" }));
  fireEvent.click(screen.getByRole("button", { name: "Nightlight" }));
  expect(send).toHaveBeenCalledWith("setNightLightMode", "2", "command", false);
});

it.each([
  ["Robot Vacuum Cleaner S1", 0, "静音"], ["K10+ Pro", 1, "標準"], ["Robot Vacuum Cleaner S1 Plus", 2, "強"], ["K10+", 3, "最大"],
] as const)("explains PowLevel=%s using its preserved numeric API value", async (model, level, translated) => {
  const send = await renderVacuumControls(model, "ja");
  expect(screen.getByText(/吸引力 · 0 静音・1 標準・2 強・3 最大/)).toHaveTextContent(`${level} ${translated}`);
  const slider = screen.getByRole("slider", { name: "吸引力" });
  if (level === 1) fireEvent.change(slider, { target: { value: "2" } });
  fireEvent.change(slider, { target: { value: String(level) } });
  expect(send).toHaveBeenLastCalledWith("PowLevel", level);
});

it("translates vacuum status and task codes while leaving unknown firmware values visible", () => {
  expect(format("Robot Vacuum Cleaner S1", "workingStatus", "Clearing")).toBe("清掃中");
  expect(format("Robot Vacuum Cleaner K20 Plus Pro", "workingStatus", "InTrouble")).toBe("異常");
  expect(format("Robot Vacuum Cleaner S10", "taskType", "fillWaterForHumi")).toBe("加湿器へ給水中");
  expect(format("Robot Vacuum Cleaner S10", "taskType", "cleanWithExplorer")).toBe("マップを作成しながら清掃中");
  expect(format("Robot Vacuum Cleaner S10", "workingStatus", "Dormant")).toBe("休止中");
  expect(format("Robot Vacuum Cleaner S30", "taskType", "collectDust")).toBe("ゴミ収集中");
  expect(format("Robot Vacuum Cleaner S30", "workingStatus", "NewFirmwareState")).toBe("NewFirmwareState");
});

it.each([
  ["Robot Vacuum Cleaner S10", "sweep_mop", { fanLevel: 4, waterLevel: 2, times: 1 }],
  ["Robot Vacuum Cleaner S20", "sweep_mop", { fanLevel: 1, waterLevel: 1, times: 2639999 }],
  ["Robot Vacuum Cleaner S30", "sweep_mop", { fanLevel: 2, waterLevel: 1, times: 2 }],
  ["K10+ Pro Combo", "mop", { fanLevel: 2, times: 1 }],
  ["K20+ Pro", "mop", { fanLevel: 1, times: 2 }],
  ["K11+ Pro", "mop", { fanLevel: 4, times: 2 }],
] as const)("validates cleaning commands for %s and preserves the parameter object", async (model, action, param) => {
  const send = await renderControls(model);
  const input = screen.getByRole("textbox", { name: "Start Clean" });
  const apply = (value: unknown) => {
    fireEvent.change(input, { target: { value: JSON.stringify(value) } });
    fireEvent.click(screen.getByRole("button", { name: "Start Clean" }));
  };
  for (const invalid of [null, 3, [], {}, { action }, { action: action === "mop" ? "sweep_mop" : "mop", param },
    { action, param: { ...param, times: 0 } }, { action, param: { ...param, fanLevel: "1" } },
    { action, param: { ...param, fanLevel: 4.5 } }, { action, param: { ...param, waterLevel: 3 } }]) {
    apply(invalid);
  }
  expect(send).not.toHaveBeenCalled();
  apply({ action, param });
  expect(send).toHaveBeenCalledWith("startClean", { action, param }, "command", false);
});

it.each(["S10", "S20"])("preserves the v1.3.2 %s cleaning draft without inventing a cycle count", async model => {
  const command = { action: "sweep", param: { fanLevel: 2, waterLevel: 1 } };
  const startClean = JSON.stringify(command);
  (window.electronStore.get as jest.Mock).mockResolvedValueOnce({ startClean });
  const send = await renderControls("Robot Vacuum Cleaner " + model);
  expect(screen.getByRole("textbox", { name: "Start Clean" })).toHaveValue(startClean);
  fireEvent.click(screen.getByRole("button", { name: "Start Clean" }));
  expect(send).toHaveBeenCalledWith("startClean", command, "command", false);
  expect(send.mock.calls[0][1].param).not.toHaveProperty("times");
});

it("permits a single valid change on K11+ Pro and rejects empty or invalid changes", () => {
  const spec = findDeviceDefinition("K11+ Pro")?.commands?.find(cmd => cmd.command === "changeParam")?.parameter;
  if (spec?.type !== "text") throw new Error("Missing vacuum settings");
  expect(spec.validateJson?.({ fanLevel: 4 })).toBe(true);
  expect(spec.validateJson?.({ times: 2639999 })).toBe(true);
  expect(translate("ja", spec.helperText ?? "")).toContain("1〜2639999");
  for (const invalid of [{}, { waterLevel: 0 }, { times: 2640000 }, { fanLevel: "1" }]) {
    expect(spec.validateJson?.(invalid)).toBe(false);
  }
});

it("adds S30 dust collection and sends selfClean=4, without changing other values", async () => {
  const send = await renderControls("Robot Vacuum Cleaner S30");
  const selector = screen.getByRole("combobox", { name: "Self Clean" });
  for (const [value, displayed] of [[1, "Wash Mop"], [2, "Start Mop Drying"], [3, "Stop Mop Drying"], [4, "Empty dustbin"]] as const) {
    fireEvent.mouseDown(selector);
    fireEvent.click(screen.getByRole("option", { name: displayed }));
    fireEvent.click(screen.getByRole("button", { name: "Self Clean" }));
    expect(send).toHaveBeenLastCalledWith("selfClean", value, "command", false);
  }
  expect(send).toHaveBeenCalledTimes(4);
});

it.each(["S10", "S20"])("sends %s humidifier refill with default and displays the S10 safety note", async model => {
  const send = await renderControls("Robot Vacuum Cleaner " + model, "ja");
  expect(screen.getByText("S10では、水交換ステーションに洗浄液を入れている間、加湿器への自動給水をオフにしてください。"))
    .toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "加湿器へ給水" }));
  expect(send).toHaveBeenCalledWith("addWaterForHumi", "default", "command", false);
});
