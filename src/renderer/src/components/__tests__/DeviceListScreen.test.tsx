import { act, fireEvent, render, screen } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { DeviceListScreen } from "../DeviceListScreen";
import { LightControls } from "../device-controls/LightControls";
import { sessionChanged } from "../../store/session";
import settings, { setLanguage } from "../../store/slices/settingsSlice";
import scenes from "../../store/slices/sceneSlice";
import devices from "../../store/slices/deviceSlice";
import { createPreferencePersistenceMiddleware } from "../../store/store";

const deviceList = Array.from({ length: 13 }, (_, i) => ({
  deviceId: String(i), deviceName: "Room " + i,
  deviceType: i === 12 ? "Meter Plus" : "Meter", hubDeviceId: "hub", enableCloudService: true,
}));

function makeStore() {
  const store = configureStore({
    reducer: { settings, devices, scenes },
    middleware: defaults => defaults().concat(createPreferencePersistenceMiddleware()),
  });
  store.dispatch(sessionChanged({ deviceList, infraredRemoteList: [] }));
  return store;
}

it("shows all devices without search or pagination and keeps the full order when reordering", () => {
  const store = makeStore();
  render(<Provider store={store}><DeviceListScreen onDeviceSelect={jest.fn()} /></Provider>);
  expect(screen.queryByRole("searchbox")).toBeNull();
  expect(screen.getAllByText(/^Room \d+$/)).toHaveLength(deviceList.length);
  expect(screen.queryByRole("button", { name: /Show more devices/ })).toBeNull();
  expect(screen.getByText("Room 12")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Reorder" }));
  expect(screen.getAllByText(/^Room \d+$/)).toHaveLength(deviceList.length);
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  expect(store.getState().devices.deviceOrder).toEqual(deviceList.map(d => d.deviceId));
});

it("keeps controls and their draft on the same device throughout a reorder", async () => {
  const store = makeStore();
  store.dispatch(sessionChanged({
    deviceList: [{ ...deviceList[0], deviceType: "Color Bulb" }, deviceList[1]],
    infraredRemoteList: [],
  }));
  const send = window.switchBotBridge.sendCommand as jest.Mock;
  send.mockClear();
  await act(async () => {
    render(<Provider store={store}><DeviceListScreen onDeviceSelect={jest.fn()} /></Provider>);
  });
  const color = screen.getByLabelText<HTMLInputElement>("Color (#RRGGBB)");
  const order = () => screen.getAllByText(/^Room /).map(label => label.textContent);
  fireEvent.change(color, { target: { value: "#123456" } });
  fireEvent.click(screen.getByRole("button", { name: "Reorder" }));
  expect(screen.getByRole("button", { name: "Room 0" })).toBeDisabled();
  const on = screen.getByRole("button", { name: "On" });
  expect(on).toBeEnabled();
  fireEvent.mouseDown(on, { clientX: 10, clientY: 10 });
  fireEvent.mouseMove(on, { clientX: 44, clientY: 10, buttons: 1 });
  fireEvent.mouseMove(on, { clientX: 10, clientY: 10, buttons: 1 });
  fireEvent.mouseUp(on, { clientX: 10, clientY: 10 });
  fireEvent.click(on, { detail: 1 });
  expect(send).not.toHaveBeenCalled();
  fireEvent.mouseDown(on, { clientX: 10, clientY: 10 });
  fireEvent.mouseOut(on, { relatedTarget: document.body, buttons: 1 });
  fireEvent.mouseUp(on, { clientX: 10, clientY: 10 });
  fireEvent.click(on, { detail: 1 });
  expect(send).not.toHaveBeenCalled();
  fireEvent.mouseDown(on, { clientX: 8 });
  fireEvent.mouseUp(on, { clientX: 30 });
  fireEvent.click(on, { detail: 1 });
  expect(send).not.toHaveBeenCalled();
  fireEvent.mouseDown(on, { clientX: 10 });
  fireEvent.mouseUp(on, { clientX: 12 });
  await act(async () => { fireEvent.click(on, { detail: 1 }); });
  expect(send.mock.calls).toEqual([["0", "turnOn", "default", "command"]]);
  send.mockClear();
  const target = screen.getByText("Room 1");
  color.select();
  fireEvent.dragStart(color, { dataTransfer: {} });
  expect(fireEvent.dragOver(target)).toBe(true);
  expect(fireEvent.drop(target)).toBe(true);
  fireEvent.dragEnd(color);
  expect(order()).toEqual(["Room 0", "Room 1"]);

  fireEvent.dragStart(on.closest('[draggable="true"]')!, { dataTransfer: {} });
  fireEvent.dragOver(target);
  fireEvent.drop(target);
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  expect(send).not.toHaveBeenCalled();
  expect(order()).toEqual(["Room 1", "Room 0"]);
  expect(window.electronStore.set).toHaveBeenCalledWith("deviceOrder", ["1", "0"]);
  expect(screen.getByLabelText("Color (#RRGGBB)")).toBe(color);
  expect(color).toHaveValue("#123456");
  expect(screen.getByRole("button", { name: "Room 0" })).toBeEnabled();
  await act(async () => { fireEvent.click(screen.getByRole("button", { name: "Apply" })); });
  expect(send.mock.calls).toEqual([["0", "setColor", "18:52:86", "command"]]);
});

it("only hides known physical models, including when a remote has the same name", () => {
  const store = makeStore();
  store.dispatch(sessionChanged({
    deviceList: [
      { ...deviceList[0], deviceType: "Pan Tilt Cam" },
      { ...deviceList[1], deviceType: "Pan Tilt Cam XL" },
    ],
    infraredRemoteList: [{ deviceId: "ir", deviceName: "My remote", remoteType: "Pan Tilt Cam", hubDeviceId: "hub" }],
  }));
  render(<Provider store={store}><DeviceListScreen onDeviceSelect={jest.fn()} /></Provider>);
  expect(screen.queryByText("Room 0")).toBeNull();
  expect(screen.getByText("Room 1")).toBeInTheDocument();
  expect(screen.getByText("My remote")).toBeInTheDocument();
});

it("translates color input errors and sends the API RGB parameter only for a valid color", async () => {
  const store = makeStore();
  store.dispatch(setLanguage("ja"));
  const sendCommand = jest.fn();
  await act(async () => {
    render(<Provider store={store}>
      <LightControls device={{ ...deviceList[0], deviceType: "Color Bulb" }} sendCommand={sendCommand} controlsDisabled={false} />
    </Provider>);
  });
  const field = screen.getByLabelText("色（#RRGGBB）");
  const apply = screen.getByRole("button", { name: "適用" });
  fireEvent.change(field, { target: { value: "ff#0000" } });
  expect(apply).toBeDisabled();
  expect(field).toHaveAttribute("aria-invalid", "true");
  fireEvent.change(field, { target: { value: "#0102ff" } });
  fireEvent.click(apply);
  expect(sendCommand).toHaveBeenCalledWith("setColor", "1:2:255");
});
