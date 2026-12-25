import React from "react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { render, screen } from "@testing-library/react";
import { AnyDevice } from "../../../../api/types";
import { DeviceCard } from "../DeviceCard";
import devicesReducer from "../../store/slices/deviceSlice";

jest.mock("../DeviceControls", () => ({
  DeviceControls: ({ status }: { status?: Record<string, unknown> }) => (
    <div data-testid="device-controls" data-temperature={status?.temperature ?? ""} />
  ),
}));
jest.mock("../../useTranslation", () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

const createStore = () => configureStore({
  reducer: {
    devices: devicesReducer,
    settings: () => ({ language: "en" }),
  },
});

describe("DeviceCard", () => {
  it("renders a fallback label for a device without a deviceType", () => {
    const store = createStore();
    const unknown = {
      deviceId: "unknown-1",
      deviceName: "Unknown device",
      enableCloudService: true,
      hubDeviceId: "hub-1",
    } as AnyDevice;

    render(
      <Provider store={store}>
        <DeviceCard device={unknown} onSelect={() => undefined} />
      </Provider>
    );

    expect(screen.getByText("Unknown device type")).toBeInTheDocument();
    expect(screen.getByTestId("device-controls")).toBeInTheDocument();
  });

  it("disables navigation and omits controls while devices are being reordered", () => {
    const store = createStore();
    const meter: AnyDevice = {
      deviceId: "meter-1",
      deviceName: "Office Meter",
      deviceType: "Meter",
      enableCloudService: true,
      hubDeviceId: "hub-1",
    };

    render(
      <Provider store={store}>
        <DeviceCard device={meter} onSelect={() => undefined} isReordering />
      </Provider>
    );

    expect(screen.getByRole("button", { name: "Office Meter" })).toBeDisabled();
    expect(screen.queryByTestId("device-controls")).not.toBeInTheDocument();
  });

  it("does not render physical status fields for an infrared remote", () => {
    const store = createStore();
    const remote = {
      deviceId: "remote-1",
      deviceName: "Meter remote",
      deviceType: "Meter",
      remoteType: "Meter",
      enableCloudService: true,
      hubDeviceId: "hub-1",
      isInfraredRemote: true as const,
    } as AnyDevice;

    render(
      <Provider store={store}>
        <DeviceCard
          device={remote}
          status={{ deviceId: "remote-1", deviceType: "Meter", hubDeviceId: "hub-1", temperature: 23 }}
          onSelect={() => undefined}
        />
      </Provider>
    );

    expect(screen.queryByText("Temp")).not.toBeInTheDocument();
    expect(screen.queryByText("23.0°C")).not.toBeInTheDocument();
    expect(screen.getByTestId("device-controls")).toHaveAttribute("data-temperature", "");
  });
});
