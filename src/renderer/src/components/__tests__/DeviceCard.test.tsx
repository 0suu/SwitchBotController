import React from "react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { render, screen } from "@testing-library/react";
import { AnyDevice } from "../../../../api/types";
import { DeviceCard } from "../DeviceCard";
import { deviceDefinitions, getStatusFieldsForDevice } from "../../deviceDefinitions";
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
  function renderCard(deviceType: string, status: Record<string, unknown>) {
    const device = { deviceId: "d", deviceName: "Desk", deviceType, enableCloudService: true, hubDeviceId: "hub" };
    return render(<Provider store={createStore()}><DeviceCard device={device} status={status} onSelect={jest.fn()} /></Provider>);
  }

  it("has an icon for every visible device definition", () => {
    expect(deviceDefinitions.filter(def => !def.hide && !def.icon).map(def => def.key)).toEqual([]);
  });

  it.each(["Bot", "Color Bulb", "WoPlugJP", "Battery Circulator Fan 2 Pro", "Humidifier2"])(
    "shows a labelled power icon for %s without repeating the power text", type => {
      renderCard(type, { power: "on" });
      expect(screen.getByRole("img", { name: "Power: On" })).toBeInTheDocument();
      expect(screen.queryByText(/Power:/)).toBeNull();
    }
  );

  it("keeps a zero battery reading, off state and the control values separate", () => {
    renderCard("Bot", { power: "off", battery: 0 });
    expect(screen.getByRole("img", { name: "Power: Off" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Battery: 0%" })).toHaveTextContent("0%");
    expect(screen.getByRole("button", { name: "Desk" })).toBeEnabled();
  });

  it.each(["Plug Mini (EU)", "Plug Mini (IT)", "Outdoor Plug (EU)"])(
    "distinguishes zero watts from energy usage and the switch state on %s", deviceType => {
      renderCard(deviceType, { power: 0, switchStatus: 1, electricCurrent: 0, usedElectricity: 16 });
      expect(screen.getByRole("img", { name: "Switch: On" })).toBeInTheDocument();
      expect(screen.getByRole("img", { name: "Current power: 0.0 W" })).toHaveTextContent("0.0 W");
      expect(screen.getByText("0 mA")).toBeInTheDocument();
      expect(screen.getByText("Used Electricity: 16")).toBeInTheDocument();
      expect(screen.queryByLabelText("Power: Off")).toBeNull();
    }
  );

  it("does not treat a malformed wattage as a second switch", () => {
    renderCard("Plug Mini (EU)", { switchStatus: 0, power: "on" });
    expect(screen.getByRole("img")).toHaveAccessibleName("Switch: Off");
  });

  it("keeps relay channels identifiable and independent", () => {
    renderCard("Relay Switch 2PM", { switch1Status: 0, switch2Status: 1, switch1Power: 0, switch2Power: 12.5 });
    expect(screen.getByRole("img", { name: "Channel 1: Off" })).toHaveTextContent("1");
    expect(screen.getByRole("img", { name: "Channel 2: On" })).toHaveTextContent("2");
    expect(screen.getByText(/0.0 W/)).toBeInTheDocument();
    expect(screen.getByText(/12.5 W/)).toBeInTheDocument();
  });

  it("distinguishes the lock from the door and preserves unknown states", () => {
    renderCard("Smart Lock Pro", { lockState: "unlocked", doorState: "closed", battery: 14, calibrate: false });
    expect(screen.getByRole("img", { name: "unlocked" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Door: closed" })).toHaveTextContent("closed");
    expect(screen.getByText("14%")).toBeInTheDocument();
    expect(screen.getByText(/false/)).toBeInTheDocument();
  });

  it("never shows an unrecognized switch state as off", () => {
    renderCard("Plug Mini (EU)", { switchStatus: 2, power: 1 });
    expect(screen.getByText("Switch: 2")).toBeInTheDocument();
    expect(screen.getByText("1.0 W")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Off/)).toBeNull();
  });

  it("separates the charging base and vacuum battery", () => {
    renderCard("Robot Vacuum Cleaner S10", { battery: 71, waterBaseBattery: 30, workingStatus: "docked" });
    expect(screen.getByRole("img", { name: "Battery: 71%" })).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Water Base Battery: 30%" })).toHaveTextContent("30%");
    expect(screen.getByText("docked")).toBeInTheDocument();
  });

  it("shows every reported climate reading once, including numeric zeroes", () => {
    renderCard("MeterPro(CO2)", { temperature: 0, humidity: 0, CO2: 650, battery: 95 });
    for (const value of ["0.0°C", "0%", "650 ppm", "95%"]) expect(screen.getByText(value)).toBeInTheDocument();
    expect(screen.getByTestId("device-controls")).toHaveAttribute("data-temperature", "0");
  });

  it("shows actual color values accessibly and keeps unrecognized text readable", () => {
    renderCard("Color Bulb", { color: "18:52:86", power: "unknown", brightness: 0 });
    expect(screen.getByRole("img", { name: "Color: 18:52:86" })).toBeInTheDocument();
    expect(screen.getByText("Power: unknown")).toBeInTheDocument();
    expect(screen.getByText("Brightness: 0%")).toBeInTheDocument();
  });

  it.each(["Humidifier2", "Evaporative Humidifier"])("labels the %s readings, including false values", deviceType => {
    renderCard(deviceType, { power: "on", humidity: 45, mode: 2, drying: false, childLock: false, filterElement: 85 });
    for (const label of ["Humidity: 45%", "Mode: 2", "Drying: false", "ChildLock: false"]) {
      expect(screen.getByText(label).closest(".MuiChip-outlined")).toBeInTheDocument();
    }
    expect(screen.queryByText(/Filter/)).toBeNull();
    expect(screen.getByRole("img", { name: "Power: On" })).toBeInTheDocument();
  });

  it.each(["Ceiling Light", "Ceiling Light Pro"])("labels brightness and color temperature on %s", deviceType => {
    renderCard(deviceType, { power: "off", brightness: 80, colorTemperature: 6500 });
    for (const label of ["Brightness: 80%", "ColorTemp: 6500K"]) {
      expect(screen.getByText(label).closest(".MuiChip-outlined")).toBeInTheDocument();
    }
    expect(screen.getByRole("img", { name: "Power: Off" })).toBeInTheDocument();
  });

  it("keeps main and color light readings distinct", () => {
    renderCard("RGBICWW Ceiling Light", {
      power: "on", mainLightPower: "on", mainLightBrightness: 42, mainLightColorTemp: 3500,
      colorLightPower: "off", colorLightBrightness: 20, colorLightRGB: "20:30:40",
    });
    expect(screen.getByLabelText("Power: On")).toBeInTheDocument();
    expect(screen.getByLabelText("Main Light: On")).toBeInTheDocument();
    expect(screen.getByLabelText("Color Light: Off")).toBeInTheDocument();
    expect(screen.getByText("Main Light Brightness: 42%")).toBeInTheDocument();
    expect(screen.getByText("Main Light Color Temperature: 3500 K")).toBeInTheDocument();
    expect(screen.getByText("Color Light Brightness: 20%")).toBeInTheDocument();
  });

  it.each([[0, "No leak"], [1, "Leak detected"], [2, "Leak: 2"]])(
    "shows the water detector result as text for code %s", (status, expected) => {
      renderCard("Water Detector", { status });
      expect(screen.getByText(String(expected))).toBeInTheDocument();
    }
  );

  it("does not invent states or measurements before the data arrives", () => {
    renderCard("Bot", { power: null, battery: null });
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByText(/null|undefined|NaN/)).toBeNull();
  });

  it.each(["Plug Mini (JP)", "Plug Mini (US)", "WoPlugJP", "WoPlugUS"])(
    "shows watts and current on the %s card and keeps daily minutes for details only", deviceType => {
      renderCard(deviceType, { weight: 38.5, electricityOfDay: 55, electricCurrent: 500 });

      expect(screen.getByRole("img", { name: "Current power: 38.5 W" })).toHaveTextContent("38.5 W");
      expect(screen.getByRole("img", { name: "Current: 500 mA" })).toHaveTextContent("500 mA");
      expect(screen.queryByText(/Minutes Used Today|55 min/)).toBeNull();
      const minutes = getStatusFieldsForDevice(deviceType).find(field => field.key === "electricityOfDay");
      expect(minutes?.formatter?.(55)).toBe("55 min");
    }
  );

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
