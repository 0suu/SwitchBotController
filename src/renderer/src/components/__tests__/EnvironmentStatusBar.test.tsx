import { configureStore } from "@reduxjs/toolkit";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { Provider } from "react-redux";
import { EnvironmentStatusBar } from "../EnvironmentStatusBar";
import { sessionChanged } from "../../store/session";
import devices, { fetchDeviceStatus } from "../../store/slices/deviceSlice";
import settings, { setLanguage, setPinnedEnvironmentDeviceIds } from "../../store/slices/settingsSlice";

it.each([
  ["Plug Mini (JP)", { power: "on", weight: 408.2, voltage: 100, electricCurrent: 4267 }, "408.2 W"],
  ["WoPlugJP", { power: "off", weight: 0, electricityOfDay: 120, electricCurrent: 0 }, "0.0 W"],
  ["Plug Mini (US)", { weight: 24, voltage: 120, electricCurrent: 500 }, "24.0 W"],
  ["WoPlugUS", { weight: 3.5 }, "3.5 W"],
  ["Plug Mini (US)", { weight: "38.5", electricCurrent: 450 }, "38.5 W"],
  ["Plug Mini (JP)", { weight: "  ", electricCurrent: 0 }, "0 mA"],
  ["Plug Mini (JP)", { power: "on", weight: null, electricCurrent: 500 }, "500 mA"],
  ["Plug Mini (US)", { weight: "unknown", electricCurrent: 500 }, "500 mA"],
  ["Plug Mini (US)", { voltage: 120, electricCurrent: 500 }, "500 mA"],
  ["WoPlugUS", { voltage: 120, electricCurrent: 0 }, "0 mA"],
  ["Plug Mini (JP)", { voltage: 100, power: "on", electricCurrent: 350 }, "350 mA"],
  ["Plug Mini (JP)", { voltage: 100, power: "on" }, "100.0 V"],
  ["Plug Mini (US)", { voltage: 120 }, "120.0 V"],
  ["WoPlugJP", { power: "off" }, "オフ"],
  ["Plug Mini (JP)", { power: "" }, "—"],
  ["Plug Mini (JP)", { power: "   " }, "—"],
  ["Plug Mini (EU)", { power: 12.5, electricCurrent: 80 }, "12.5 W"],
  ["Plug Mini (EU)", { power: "12.5", electricCurrent: 80 }, "12.5 W"],
  ["Plug Mini (IT)", { power: 0, electricCurrent: 0 }, "0.0 W"],
  ["Plug Mini", { power: 35 }, "35.0 W"],
  ["Plug Mini", { power: "0" }, "0.0 W"],
  ["Plug Mini", { power: "on" }, "オン"],
  ["Plug Mini", { switchStatus: 0 }, "オフ"],
  ["Plug Mini", { switchStatus: 1 }, "オン"],
  ["Plug Mini", {}, "—"],
  ["Plug Mini (EU)", { power: false, switchStatus: 1 }, "オン"],
  ["Plug Mini (IT)", { power: "on", switchStatus: 0 }, "オフ"],
  ["Plug Mini", { power: false }, "オフ"],
  ["Plug Mini", { power: "unknown", switchStatus: 1 }, "オン"],
  ["Meter", { temperature: 23.5 }, "23.5°C / —"],
  ["Meter", { humidity: 45 }, "— / 45%"],
  ["MeterPro(CO2)", { temperature: 0, humidity: 0, CO2: 0 }, "0.0°C / 0% / 0 ppm"],
  ["MeterPro(CO2)", { temperature: 0, humidity: 0, CO2: " " }, "0.0°C / 0%"],
] as const)("shows the same available reading on the pin and menu for %s", (deviceType, values, expected) => {
  const store = configureStore({ reducer: { settings, devices } });
  const device = { deviceId: "plug", deviceName: "Desk", deviceType, hubDeviceId: "hub", enableCloudService: true };
  store.dispatch(sessionChanged({ deviceList: [device], infraredRemoteList: [] }));
  store.dispatch(setLanguage("ja"));
  store.dispatch(setPinnedEnvironmentDeviceIds(["plug"]));
  store.dispatch(fetchDeviceStatus.pending("id", "plug"));
  store.dispatch(fetchDeviceStatus.fulfilled({
    deviceId: "plug", status: { ...device, ...values }, sessionGeneration: store.getState().devices.sessionGeneration,
  }, "id", "plug"));

  render(<Provider store={store}><EnvironmentStatusBar /></Provider>);
  const pin = screen.getByRole("button", { name: "Desk: " + expected });
  expect(pin).toHaveTextContent(expected.replaceAll(" / ", ""));
  fireEvent.click(pin);
  expect(within(screen.getByRole("menu")).getByText(expected)).toBeInTheDocument();
});

it("keeps the first pin in place when another plug replies first", () => {
  const originalWidth = window.innerWidth;
  window.innerWidth = 390;
  try {
    const store = configureStore({ reducer: { settings, devices } });
    const deviceList = ["Desk", "Fan"].map(deviceId => ({
      deviceId, deviceName: deviceId, deviceType: "Plug Mini (JP)", hubDeviceId: "hub", enableCloudService: true,
    }));
    store.dispatch(sessionChanged({ deviceList, infraredRemoteList: [] }));
    store.dispatch(setPinnedEnvironmentDeviceIds(["Desk", "Fan"]));
    const reply = (index: number, weight: number) => {
      const device = deviceList[index];
      store.dispatch(fetchDeviceStatus.pending("request", device.deviceId));
      store.dispatch(fetchDeviceStatus.fulfilled({
        deviceId: device.deviceId, sessionGeneration: store.getState().devices.sessionGeneration, status: { ...device, weight },
      }, "request", device.deviceId));
    };
    reply(1, 42);
    render(<Provider store={store}><EnvironmentStatusBar /></Provider>);
    const pin = screen.getByRole("button", { name: "Desk: —, +1" });
    expect(pin).not.toHaveTextContent("42.0 W");
    act(() => reply(0, 0));
    expect(pin).toHaveAccessibleName("Desk: 0.0 W, +1");
    fireEvent.click(pin);
    const fan = screen.getByRole("menuitemcheckbox", { name: /Fan/, checked: true });
    expect(fan).toHaveTextContent("42.0 W");
    fireEvent.click(fan);
    expect(fan).toHaveAttribute("aria-checked", "false");
    expect(pin).toHaveAccessibleName("Desk: 0.0 W");
  } finally {
    window.innerWidth = originalWidth;
  }
});

it.each([
  ["Plug Mini (JP)", { weight: 40 }, "前回値: 40.0 W"],
  ["Plug Mini (US)", { weight: 0 }, "前回値: 0.0 W"],
  ["Plug Mini (US)", {}, "—"],
  ["Meter", { temperature: " ", humidity: "" }, "—"],
] as const)("only marks a cached reading when %s reported a value (%j)", (deviceType, values, expected) => {
  const store = configureStore({ reducer: { settings, devices } });
  const device = { deviceId: "p", deviceName: "Desk", deviceType, hubDeviceId: "hub", enableCloudService: true };
  store.dispatch(sessionChanged({ deviceList: [device], infraredRemoteList: [] }));
  store.dispatch(setLanguage("ja"));
  store.dispatch(setPinnedEnvironmentDeviceIds(["p"]));
  const meta = { deviceId: "p", sessionGeneration: store.getState().devices.sessionGeneration };
  store.dispatch(fetchDeviceStatus.pending("initial", "p"));
  store.dispatch(fetchDeviceStatus.fulfilled({ ...meta, status: { ...device, ...values } }, "initial", "p"));
  store.dispatch(fetchDeviceStatus.pending("failed", "p"));
  store.dispatch(fetchDeviceStatus.rejected(null, "failed", "p", { ...meta, error: "offline" }));
  render(<Provider store={store}><EnvironmentStatusBar /></Provider>);
  const pin = screen.getByRole("button", { name: "Desk: " + expected });
  expect(pin.textContent).toBe(expected.replace(": ", ""));
  fireEvent.click(pin);
  const menu = within(screen.getByRole("menu"));
  expect(menu.getByText(expected)).toBeInTheDocument();
  act(() => { store.dispatch(fetchDeviceStatus.pending("retry", "p")); });
  expect(pin).toHaveAccessibleName("Desk: " + expected);
  const status = { ...device, temperature: 0, humidity: 0, weight: 0 };
  act(() => { store.dispatch(fetchDeviceStatus.fulfilled({ ...meta, status }, "retry", "p")); });
  const fresh = deviceType === "Meter" ? "0.0°C / 0%" : "0.0 W";
  expect(pin).toHaveAccessibleName("Desk: " + fresh);
  expect(menu.getByText(fresh)).toBeInTheDocument();
});
