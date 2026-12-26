import { act, fireEvent, render, screen } from "@testing-library/react";
import { Provider } from "react-redux";
import { configureStore } from "@reduxjs/toolkit";
import { AnyDevice, DeviceStatusResponseBody } from "../../../../api/types";
import { DeviceDetailScreen } from "../DeviceDetailScreen";
import deviceReducer, {
  fetchDeviceStatus,
  pollAllDeviceStatuses,
} from "../../store/slices/deviceSlice";
import settingsReducer from "../../store/slices/settingsSlice";
import scenesReducer from "../../store/slices/sceneSlice";
import { sessionChanged } from "../../store/session";

const meter = (deviceId: string): AnyDevice => ({
  deviceId,
  deviceName: deviceId,
  deviceType: "Meter",
  enableCloudService: true,
  hubDeviceId: "hub-1",
});

const meterStatus = (deviceId: string, temperature: number): DeviceStatusResponseBody => ({
  deviceId,
  deviceType: "Meter",
  hubDeviceId: "hub-1",
  temperature,
});

it("keeps the last status visible and allows one manual refresh while the device is queued by a poll", async () => {
  const pendingReplies = new Map<string, (reply: unknown) => void>();
  const getDeviceStatus = window.switchBotBridge.getDeviceStatus as jest.Mock;
  getDeviceStatus.mockReset().mockImplementation((deviceId: string) => new Promise((resolve) => {
    pendingReplies.set(deviceId, resolve);
  }));
  const store = configureStore({
    reducer: {
      devices: deviceReducer,
      settings: settingsReducer,
      scenes: scenesReducer,
    },
  });
  store.dispatch(sessionChanged({ deviceList: ["a", "b", "c", "d"].map(meter), infraredRemoteList: [] }));
  store.dispatch(fetchDeviceStatus.pending("cached-d", "d"));
  store.dispatch(fetchDeviceStatus.fulfilled(
    { deviceId: "d", status: meterStatus("d", 23.9), sessionGeneration: 1 },
    "cached-d",
    "d"
  ));

  const poll = store.dispatch(pollAllDeviceStatuses());
  expect(getDeviceStatus.mock.calls.map(([id]) => id)).toEqual(["a", "b", "c"]);
  render(
    <Provider store={store}>
      <DeviceDetailScreen deviceId="d" onBack={jest.fn()} />
    </Provider>
  );

  expect(screen.getByText("23.9°C")).toBeInTheDocument();
  const refreshButton = screen.getByRole("button", { name: "Refresh Status" });
  expect(refreshButton).toBeEnabled();
  fireEvent.click(refreshButton);
  expect(getDeviceStatus.mock.calls.map(([id]) => id)).toEqual(["a", "b", "c", "d"]);
  expect(screen.getByText("23.9°C")).toBeInTheDocument();
  expect(screen.getByText("Loading status...")).toBeInTheDocument();

  await act(async () => {
    for (const id of ["d", "a", "b", "c"]) {
      pendingReplies.get(id)!({
        success: true,
        data: { statusCode: 100, body: meterStatus(id, id === "d" ? 24.1 : 20) },
      });
    }
    await poll;
  });

  expect(getDeviceStatus.mock.calls.filter(([id]) => id === "d")).toHaveLength(1);
  expect(screen.getByText("24.1°C")).toBeInTheDocument();
  expect(screen.queryByText("Loading status...")).not.toBeInTheDocument();
});
