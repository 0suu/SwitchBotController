import { act, fireEvent, render, screen } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import type { ComponentType } from "react";
import type { DeviceControlProps } from "../DeviceControls.types";
import settings, { setLanguage } from "../../../store/slices/settingsSlice";
import { getStatusFieldsForDevice } from "../../../deviceDefinitions";
import { translate } from "../../../i18n";
import scenes from "../../../store/slices/sceneSlice";
import devices from "../../../store/slices/deviceSlice";
import { LightControls } from "../LightControls";
import { CurtainControls } from "../CurtainControls";
import { FanControls } from "../FanControls";
import { HumidifierControls } from "../HumidifierControls";
import { InfraredRemoteControls } from "../InfraredRemoteControls";
import { VacuumControls } from "../VacuumControls";

async function renderPanel(Panel: ComponentType<DeviceControlProps>, deviceType: string, language: "en" | "ja" = "en") {
  const store = configureStore({ reducer: { settings, devices, scenes } });
  store.dispatch(setLanguage(language));
  const device = { deviceType, deviceId: "test", deviceName: "Name", hubDeviceId: "hub", enableCloudService: true };
  const sendCommand = jest.fn();
  await act(async () => {
    render(
      <Provider store={store}>
        <Panel device={device} sendCommand={sendCommand} controlsDisabled={false} showChildLockControls />
      </Provider>
    );
  });
  return sendCommand;
}

it.each([
  ["Floor Lamp", 0], ["RGBICWW Floor Lamp", 0], ["Strip Light 3", 0],
  ["Ceiling Light", 1], ["Color Bulb", 1], ["Strip Light", 1],
] as const)("uses the brightness limits for %s and sends the lower bound", async (model, min) => {
  const send = await renderPanel(LightControls, model);
  const brightness = screen.getByRole("slider", { name: "Brightness" });
  expect(brightness).toHaveAttribute("min", String(min));
  expect(brightness).toHaveAttribute("max", "100");
  fireEvent.change(brightness, { target: { value: String(min) } });
  expect(send).toHaveBeenCalledWith("setBrightness", min);
  const temperature = screen.queryByRole("slider", { name: "Color temperature" });
  if (model === "Strip Light") {
    expect(temperature).toBeNull();
  } else {
    expect(temperature).toHaveAttribute("step", "100");
    expect(temperature).toHaveValue("4000");
  }
});

it.each(["Curtain4", "Curtain 3"])("encodes the position for %s", async model => {
  const send = await renderPanel(CurtainControls, model);
  fireEvent.change(screen.getByRole("slider"), { target: { value: "25" } });
  expect(send).toHaveBeenCalledWith("setPosition", "0,ff,25");
});

it("allows suction level zero", async () => {
  const send = await renderPanel(VacuumControls, "K10+ Pro");
  fireEvent.change(screen.getByRole("slider"), { target: { value: "0" } });
  expect(send).toHaveBeenCalledWith("PowLevel", 0);
});

it("restores the saved K10+ suction draft and does not reload it on rerender", async () => {
  jest.useFakeTimers();
  (window.electronStore.get as jest.Mock).mockReset();
  (window.electronStore.set as jest.Mock).mockReset().mockResolvedValue({ success: true });
  (window.electronStore.get as jest.Mock).mockImplementation(async (key: string) =>
    key === "deviceControlDrafts.device-migration-k10.vacuum"
      ? undefined
      : key === "deviceControlDrafts.device-migration-k10.dynamicControls"
        ? { PowLevel: 2 }
        : undefined
  );
  const device = {
    deviceType: "K10+",
    deviceId: "device-migration-k10",
    deviceName: "Name",
    hubDeviceId: "hub",
    enableCloudService: true,
  };
  const sendCommand = jest.fn();
  const store = configureStore({ reducer: { settings, devices, scenes } });
  const result = render(
    <Provider store={store}>
      <VacuumControls device={device} sendCommand={sendCommand} controlsDisabled={false} />
    </Provider>
  );
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });

  expect(screen.getByRole("slider", { name: "Vacuum suction level" })).toHaveValue("2");
  await act(async () => {
    jest.advanceTimersByTime(250);
    await Promise.resolve();
    await Promise.resolve();
  });
  expect(window.electronStore.set).toHaveBeenCalledWith(
    "deviceControlDrafts.device-migration-k10.vacuum",
    { vacuumPowerLevel: 2 }
  );
  expect(window.electronStore.get).toHaveBeenCalledTimes(2);
  result.rerender(
    <Provider store={store}>
      <VacuumControls device={device} sendCommand={sendCommand} controlsDisabled={false} />
    </Provider>
  );
  await act(async () => { await Promise.resolve(); await Promise.resolve(); });
  expect(window.electronStore.get).toHaveBeenCalledTimes(2);
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
});

it("uses the fan's own wind and nightlight codes", async () => {
  const send = await renderPanel(FanControls, "Battery Circulator Fan");
  fireEvent.click(screen.getByRole("button", { name: "Baby" }));
  fireEvent.click(screen.getByRole("button", { name: "Nightlight Dim" }));
  expect(send.mock.calls).toEqual([["setWindMode", "baby"], ["setNightLightMode", "2"]]);
});

it("distinguishes atomization presets from a manual percentage", async () => {
  const send = await renderPanel(HumidifierControls, "Humidifier");
  fireEvent.click(screen.getByRole("button", { name: "High" }));
  fireEvent.change(screen.getByRole("slider"), { target: { value: "22" } });
  expect(send.mock.calls).toEqual([["setMode", "103"], ["setMode", 22]]);
  expect(screen.queryByRole("button", { name: "Child Lock On" })).toBeNull();
});

it.each(["Humidifier2", "Evaporative Humidifier", "Evaporative Humidifier (Auto-refill)"])("keeps the target humidity as a draft for %s", async model => {
  const send = await renderPanel(HumidifierControls, model);
  const target = screen.getByRole("slider", { name: "Target humidity" });
  expect(target).toHaveValue("60");
  fireEvent.change(target, { target: { value: "62" } });
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Humidity mode" }));
  fireEvent.click(screen.getByRole("button", { name: "Level 4" }));
  fireEvent.click(screen.getByRole("button", { name: "Child Lock Off" }));
  expect(send.mock.calls).toEqual([
    ["setMode", { mode: 5, targetHumidify: 62 }],
    ["setMode", { mode: 1, targetHumidify: 62 }],
    ["setChildLock", false],
  ]);
});

it("uses the same Japanese evaporative humidifier modes for status and commands", async () => {
  const send = await renderPanel(HumidifierControls, "Humidifier2", "ja");
  const target = screen.getByRole("slider", { name: "目標湿度" });
  expect(target).toHaveAttribute("min", "0");
  expect(target).toHaveAttribute("max", "100");
  fireEvent.change(target, { target: { value: "55" } });
  expect(screen.getByText("目標湿度 55% 「おまかせ」で適用")).toBeInTheDocument();
  expect(send).not.toHaveBeenCalled();
  expect(screen.queryByRole("button", { name: /^(湿度|除湿)$/ })).toBeNull();
  const field = getStatusFieldsForDevice("Humidifier2").find(item => item.key === "mode")!;
  const labels = ["強", "中", "弱", "静か", "おまかせ", "おやすみ", "のど・肌", "内部乾燥"];
  labels.forEach((label, index) => {
    const mode = index + 1;
    fireEvent.click(screen.getByRole("button", { name: label }));
    expect(send).toHaveBeenLastCalledWith("setMode", { mode, targetHumidify: 55 });
    expect(translate("ja", field.formatter?.(String(mode)) ?? "")).toBe(label);
  });
});

it("keeps the air conditioner dry mode labelled 除湿 and sends mode 3", async () => {
  const send = await renderPanel(props => (
    <InfraredRemoteControls {...props} device={{ ...props.device, isInfraredRemote: true, remoteType: "Air Conditioner" }} />
  ), "Air Conditioner", "ja");
  fireEvent.mouseDown(screen.getByText("冷房"));
  fireEvent.click(screen.getByRole("option", { name: "除湿" }));
  fireEvent.click(screen.getByRole("button", { name: "送信" }));
  expect(send).toHaveBeenCalledWith("setAll", "26,3,3,on");
});
