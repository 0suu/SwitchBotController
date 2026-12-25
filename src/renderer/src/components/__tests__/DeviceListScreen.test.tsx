import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { DeviceListScreen } from "../DeviceListScreen";
import { LightControls } from "../device-controls/LightControls";
import { sessionChanged } from "../../store/session";
import settings, { setLanguage } from "../../store/slices/settingsSlice";
import scenes from "../../store/slices/sceneSlice";
import devices from "../../store/slices/deviceSlice";

const deviceList = Array.from({ length: 13 }, (_, i) => ({
  deviceId: String(i), deviceName: "Room " + i,
  deviceType: i === 12 ? "Meter Plus" : "Meter", hubDeviceId: "hub", enableCloudService: true,
}));

function makeStore() {
  const store = configureStore({ reducer: { settings, devices, scenes } });
  store.dispatch(sessionChanged({ deviceList, infraredRemoteList: [] }));
  return store;
}

it("shows every device and keeps the full order when reordering from filtered results", async () => {
  const store = makeStore();
  render(<Provider store={store}><DeviceListScreen onDeviceSelect={jest.fn()} /></Provider>);
  const search = screen.getByRole("searchbox");
  expect(screen.getAllByText(/^Room \d+$/)).toHaveLength(deviceList.length);
  expect(screen.queryByRole("button", { name: /Show more devices/ })).toBeNull();
  expect(screen.getByText("Room 12")).toBeInTheDocument();
  fireEvent.change(search, { target: { value: "unknown" } });
  expect(screen.getByRole("status")).toHaveTextContent("No matching devices");
  fireEvent.change(search, { target: { value: "room" } });
  expect(screen.getAllByText(/^Room \d+$/)).toHaveLength(deviceList.length);
  fireEvent.change(search, { target: { value: " pLuS " } });
  await waitFor(() => expect(screen.queryByText("Room 1")).toBeNull());
  expect(screen.getByText("Room 12")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Reorder" }));
  expect(screen.queryByRole("searchbox")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Done" }));
  expect(store.getState().devices.deviceOrder).toEqual(deviceList.map(d => d.deviceId));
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
