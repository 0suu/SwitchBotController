import { configureStore } from "@reduxjs/toolkit";
import { fireEvent, render, screen, within } from "@testing-library/react";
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
  ["Plug Mini (JP)", { power: "on", weight: null, electricCurrent: 500 }, "500 mA"],
  ["Plug Mini (US)", { weight: "unknown", electricCurrent: 500 }, "500 mA"],
  ["Plug Mini (US)", { voltage: 120, electricCurrent: 500 }, "500 mA"],
  ["WoPlugUS", { voltage: 120, electricCurrent: 0 }, "0 mA"],
  ["Plug Mini (JP)", { voltage: 100, power: "on", electricCurrent: 350 }, "350 mA"],
  ["Plug Mini (JP)", { voltage: 100, power: "on" }, "100.0 V"],
  ["Plug Mini (US)", { voltage: 120 }, "120.0 V"],
  ["WoPlugJP", { power: "off" }, "オフ"],
  ["Plug Mini (EU)", { power: 12.5, electricCurrent: 80 }, "12.5 W"],
  ["Plug Mini (IT)", { power: 0, electricCurrent: 0 }, "0.0 W"],
  ["Plug Mini", { power: "on" }, "オン"],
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
  expect(pin).toHaveTextContent(expected);
  fireEvent.click(pin);
  expect(within(screen.getByRole("menu")).getByText(expected)).toBeInTheDocument();
});
