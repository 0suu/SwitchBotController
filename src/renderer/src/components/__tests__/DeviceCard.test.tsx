import React from "react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { render, screen } from "@testing-library/react";
import { AnyDevice } from "../../../../api/types";
import { DeviceCard } from "../DeviceCard";
import { deviceDefinitions, getDetailReadings, getStatusFieldsForDevice } from "../../deviceDefinitions";
import { translate } from "../../i18n";
import devicesReducer from "../../store/slices/deviceSlice";

jest.mock("../DeviceControls", () => ({
  DeviceControls: ({ status }: { status?: Record<string, unknown> }) => (
    <div data-testid="device-controls" data-temperature={String(status?.temperature ?? "")} />
  ),
}));

const createStore = (language = "en") => configureStore({
  reducer: {
    devices: devicesReducer,
    settings: () => ({ language }),
  },
});

describe("DeviceCard", () => {
  function renderCard(deviceType: string, status: Record<string, unknown>, language = "en") {
    const device = { deviceId: "d", deviceName: "Desk", deviceType, enableCloudService: true, hubDeviceId: "hub" };
    return render(<Provider store={createStore(language)}><DeviceCard device={device} status={status} onSelect={jest.fn()} /></Provider>);
  }

  function expectReadings(...labels: string[]) {
    for (const label of labels) {
      const chip = screen.getByText(label).closest(".MuiChip-outlined");
      expect(chip).toHaveClass("MuiChip-sizeSmall");
      expect(chip?.querySelector("svg")).toBeNull();
    }
  }

  it("uses validated RGB color input while keeping the RGBICWW Floor Lamp default", () => {
    const parameter = deviceDefinitions.find(definition => definition.key === "rgbicwwFloorLamp")
      ?.commands?.find(command => command.command === "setColor")?.parameter;
    expect(parameter?.type).toBe("text");
    if (parameter?.type !== "text") throw new Error("Expected text color parameter");
    expect(parameter.defaultValue).toBe("255:255:255");
    expect(parameter.validate?.("18:52:86")).toBe(true);
    expect(parameter.validate?.("#123456")).toBe(true);
    expect(parameter.validate?.("256:0:0")).toBe(false);
    expect(parameter.mapValue?.("#123456")).toBe("18:52:86");
  });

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

  it.each([
    [{ power: "on", switchStatus: 1 }, "Power: On"],
    [{ power: "on", switchStatus: 0 }, "Power: On"],
    [{ switchStatus: 0 }, "Switch: Off"],
    [{ power: 35, switchStatus: 1 }, "Switch: On"],
  ] as const)("shows one switch state on a legacy Plug Mini with %j", (status, label) => {
    renderCard("Plug Mini", status);
    expect(screen.getAllByRole("img", { name: /^(Power|Switch):/ })).toHaveLength(1);
    expect(screen.getByRole("img", { name: label })).toBeInTheDocument();
    if ("power" in status && status.power === 35) expectReadings("Power: 35.0 W");
  });

  it.each(["Plug Mini (EU)", "Plug Mini (IT)", "Outdoor Plug (EU)"])(
    "distinguishes zero watts from energy usage and the switch state on %s", deviceType => {
      renderCard(deviceType, { power: 0, switchStatus: 1, electricCurrent: 0, usedElectricity: 16 });
      expect(screen.getByRole("img", { name: "Switch: On" })).toBeInTheDocument();
      expectReadings("Current power: 0.0 W", "Current: 0 mA", "Energy used today: 0.27 Wh");
      expect(screen.queryByLabelText("Power: Off")).toBeNull();
    }
  );

  it("does not treat a malformed wattage as a second switch", () => {
    renderCard("Plug Mini (EU)", { switchStatus: 0, power: "on" });
    expect(screen.getByRole("img")).toHaveAccessibleName("Switch: Off");
  });

  it("keeps relay channels identifiable and independent", () => {
    renderCard("Relay Switch 2PM", { switch1Status: 0, switch2Status: 1, switch1Power: 0, switch2Power: 12.5 });
    expectReadings("Channel 1: Off", "Channel 2: On");
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.getByText(/0.0 W/)).toBeInTheDocument();
    expect(screen.getByText(/12.5 W/)).toBeInTheDocument();
  });

  it("distinguishes the lock from the door and preserves unknown states", () => {
    renderCard("Smart Lock Pro", { lockState: "unlocked", doorState: "closed", battery: 14, calibrate: false });
    expect(screen.getByRole("img", { name: "unlocked" })).toBeInTheDocument();
    expectReadings("Door: closed", "Calibrated: false");
    expect(screen.getByText("14%")).toBeInTheDocument();
  });

  it.each([
    ["lock", "施錠"], ["unlock", "解錠"], ["locked", "施錠"], ["unlocked", "解錠"],
  ])("keeps the lock icon and the door status separate for %s", (lockState, label) => {
    renderCard("Smart Lock Pro", { lockState, doorState: "close" }, "ja");
    expect(screen.getByRole("img", { name: label })).toBeInTheDocument();
    expectReadings("ドア: 閉");
  });

  it.each([
    ["jammed", "作動異常"], ["halfLocked", "施錠不完全"], ["locking", "施錠動作中"],
    ["unlocking", "解錠動作中"], ["latchBoltLocked", "latchBoltLocked"], ["futureState", "futureState"],
  ])("does not show a locked or unlocked icon for %s", (lockState, label) => {
    renderCard("Smart Lock Ultra Max", { lockState }, "ja");
    expectReadings(`錠の状態: ${label}`);
    expect(screen.queryByRole("img")).toBeNull();
  });

  it.each([
    ["Bot", 59, "20–60%"], ["WoCurtain", 80, "≥60%"], ["Curtain 3", 15, "10–20%"],
    ["Smart Lock", 10, "<10%"], ["WoLockPro", 10, "10%"], ["Curtain4", 80, "80%"],
    ["WoCurtain4", 5, "5%"], ["Meter", 20, "10–20%"], ["MeterPlus", 60, "20–60%"],
    ["WoIOSensor", 100, "≥60%"], ["Meter Pro", 100, "100%"], ["MeterPro", 60, "60%"],
    ["Contact Sensor", 100, "≥60%"], ["Motion Sensor", 10, "<10%"], ["Presence Sensor", 20, "10–20%"],
    ["K10+", 60, "60%"], ["Lock Vision", 20, "20%"],
  ] as const)("distinguishes battery bands and exact readings on %s at %s", (type, battery, expected) => {
    renderCard(type, { battery }, "ja");
    expect(screen.getByRole("img", { name: `電池残量: ${expected}` })).toHaveTextContent(expected);
    expect(getDetailReadings(type, { battery: String(battery) })[0].value).toBe(expected);
  });

  it("does not present the non-metered relay's fixed zeros as readings", () => {
    const status = { switchStatus: 1, power: 0, voltage: 0, usedElectricity: 0, electricCurrent: 0 };
    renderCard("Relay Switch 1", status, "ja");
    expect(screen.getByRole("img", { name: "電源: オン" })).toBeInTheDocument();
    expect(screen.queryByText(/電流|電圧|電力/)).toBeNull();
    expect(getDetailReadings("Relay Switch 1", status).map(row => row.key)).toEqual(["switchStatus"]);
    expect(getDetailReadings("Relay Switch 1PM", status).map(row => row.value)).toEqual(["On", "0.0 W", "0.0 V", "0 Wh", "0 mA"]);
  });

  it("distinguishes watt-minutes, instantaneous power and usage duration", () => {
    renderCard("Relay Switch 2PM", { switch1UsedElectricity: 60, switch2UsedElectricity: 150 }, "ja");
    expectReadings("チャンネル1の本日の使用電力量: 1 Wh", "チャンネル2の本日の使用電力量: 2.5 Wh");
    expect(getDetailReadings("Plug Mini (JP)", { electricityOfDay: 60 })[0].value).toBe("60 min");
  });

  it.each(["Pan/Tilt Cam Plus 3K", "Outdoor Pan/Tilt Cam 3K", "Solar Pan/Tilt Cam 2K"])(
    "shows snapshot availability and expiry without printing the signed URL on %s", type => {
      const latestImage = { imageUrl: "https://example.test/image?signature=private", expireAt: 1900000000 };
      renderCard(type, { latestImage }, "ja");
      expectReadings("最新の画像: あり");
      expect(screen.queryByText(/signature|object Object/)).toBeNull();
      expect(getDetailReadings(type, { latestImage }).map(row => row.value)).toEqual([
        "Available", new Date(1900000000000).toLocaleString(),
      ]);
      expect(getDetailReadings(type, { latestImage: {} })[0].value).toBe("None");
      expect(getDetailReadings(type, latestImage).map(row => row.value)).toEqual([
        "Available", new Date(1900000000000).toLocaleString(),
      ]);
    }
  );

  it.each(["Pan/Tilt Cam Plus 3K", "Outdoor Pan/Tilt Cam 3K", "Solar Pan/Tilt Cam 2K"])(
    "merges duplicate image fields on %s without mixing image expiration dates", type => {
      const flat = { imageUrl: "https://example.test/flat?signature=private", expireAt: 1900000000 };
      expect(getDetailReadings(type, { latestImage: {}, imageUrl: "" }).map(row => row.value)).toEqual(["None"]);
      expect(getDetailReadings(type, {
        latestImage: { imageUrl: "", expireAt: 1900000000 }, imageUrl: " ", expireAt: 1900000000,
      }).map(row => row.value)).toEqual(["None", new Date(1900000000000).toLocaleString()]);
      expect(getDetailReadings(type, { latestImage: { expireAt: 1900000000 } }).map(row => row.value))
        .toEqual(["None", new Date(1900000000000).toLocaleString()]);
      const both = { ...flat, latestImage: {} };
      renderCard(type, both, "ja");
      expectReadings("最新の画像: あり");
      expect(screen.queryByText(/最新の画像: なし|signature/)).toBeNull();
      expect(getDetailReadings(type, both).map(row => row.value)).toEqual([
        "Available", new Date(1900000000000).toLocaleString(),
      ]);
      expect(getDetailReadings(type, { ...flat, latestImage: { imageUrl: flat.imageUrl } })).toEqual(getDetailReadings(type, both));
      const nested = { imageUrl: "https://example.test/nested?signature=other", expireAt: 1910000000 };
      expect(getDetailReadings(type, { ...flat, latestImage: nested }).map(row => row.value)).toEqual([
        "Available", new Date(1910000000000).toLocaleString(),
      ]);
      expect(getDetailReadings(type, {
        latestImage: { imageUrl: nested.imageUrl }, expireAt: 1900000000,
      }).map(row => row.value)).toEqual(["Available", new Date(1900000000000).toLocaleString()]);
      expect(getDetailReadings(type, {
        latestImage: null, ...flat,
      }).map(row => row.value)).toEqual(["Available", new Date(1900000000000).toLocaleString()]);
      expect(getDetailReadings(type, {
        latestImage: { imageUrl: nested.imageUrl }, ...flat,
      }).map(row => row.value)).toEqual(["Available"]);
    }
  );

  it("separates filter service life and elapsed hours and keeps zero", () => {
    const filterElement = { effectiveUsageHours: 240, usedHours: 0 };
    renderCard("Humidifier2", { filterElement }, "ja");
    expect(screen.queryByText(/フィルター/)).toBeNull();
    expect(getDetailReadings("Humidifier2", { filterElement }).map(row => [translate("ja", row.label), row.value]))
      .toEqual([["フィルター使用時間", "0 h"], ["フィルター有効使用時間", "240 h"]]);
  });

  it("keeps additional filter measurements in details with or without known readings", () => {
    const status = { filterElement: { remaining: 0 } };
    expect(getDetailReadings("Humidifier2", status)).toMatchObject([{ label: "remaining", value: 0 }]);
    expect(getDetailReadings("Humidifier2", { filterElement: { ...status.filterElement, usedHours: 0 } })
      .map(row => row.value)).toEqual(["0 h", 0]);
  });

  it.each([
    ["Contact Sensor", { openState: "timeOutNotClose", moveDetected: false }, ["開閉: 開いたまま", "人感: 未検知"]],
    ["Contact Sensor", { openState: "close" }, ["開閉: 閉"]],
    ["Hub 2", { lightLevel: 9 }, ["照度レベル: 9/20"]],
    ["Hub 3", { lightLevel: 9 }, ["照度レベル: 9/10"]],
    ["Hub 4", { lightLevel: 4, moveDetected: true }, ["照度レベル: 4/10", "人感: 検知"]],
    ["Presence Sensor", { detected: false, lightLevel: 7 }, ["在室: 未検知", "照度レベル: 7/20"]],
    ["Universal Remote", { chargingStatus: "uncharged" }, ["充電状態: 充電していません"]],
  ] as const)("interprets %s readings in context", (type, status, labels) => {
    renderCard(type, status, "ja");
    expectReadings(...labels);
  });

  it("renders the translated AI Frame, KATA Friends, and MindClip status values on cards", () => {
    renderCard("AI Art Frame", { displayMode: 0 }, "ja");
    expectReadings("表示モード: 静止画");

    renderCard("Kata Friends", {
      mode: "Standby", status: "Welcoming Home", childLock: "on", hospitalized: 1,
    }, "ja");
    expectReadings("モード: まってて", "ステータス: お出迎え中", "チャイルドロック: オン", "サービス状態: 修理中");

    renderCard("AI MindClip", {
      chargingStatus: 0, recordingStatus: 0, uploadStatus: 0, hasUntransferredFiles: true,
    }, "ja");
    expectReadings("充電状態: 充電していません", "録音状態: 録音していません",
      "アップロード状態: 未アップロード", "録音の転送状況: 未転送の録音あり");
  });

  it("never shows an unrecognized switch state as off", () => {
    renderCard("Plug Mini (EU)", { switchStatus: 2, power: 1 });
    expectReadings("Switch: 2", "Current power: 1.0 W");
    expect(screen.queryByLabelText(/Off/)).toBeNull();
  });

  it.each([[1, "On"], ["0", "Off"], ["on", "On"], ["OFF", "Off"], [true, "On"], [false, "Off"]] as const)(
    "uses the detail formatter for switch state %s", (value, expected) => {
      renderCard("Plug Mini (EU)", { switchStatus: value });
      expect(screen.getByRole("img", { name: `Switch: ${expected}` })).toBeInTheDocument();
      const field = getStatusFieldsForDevice("Plug Mini (EU)").find(f => f.key === "switchStatus");
      expect(field?.formatter?.(value)).toBe(expected);
    }
  );

  it("keeps curtain position and movement together as labelled text", () => {
    renderCard("Curtain3", { slidePosition: 62, moving: false, battery: 88 });
    expectReadings("Pos: 62%", "Moving: false");
    expect(screen.getByRole("img")).toHaveAccessibleName("Battery: 88%");
  });

  it("distinguishes fan speed, charging, connection and oscillation without icons", () => {
    renderCard("Battery Circulator Fan 2 Pro", {
      fanSpeed: 42, chargingStatus: "charging", onlineStatus: "online", oscillation: "on", verticalOscillation: "off",
    });
    expectReadings("Wind Speed: 42", "Charging status: charging", "Connection: online",
      "Oscillation: on", "Vertical Oscillation: off");
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("separates the charging base and vacuum battery", () => {
    renderCard("Robot Vacuum Cleaner S10", { battery: 71, waterBaseBattery: 30, workingStatus: "docked" });
    expect(screen.getByRole("img", { name: "Battery: 71%" })).toBeInTheDocument();
    expectReadings("Water Base Battery: 30%", "Status: docked");
  });

  it("shows every reported climate reading once, including numeric zeroes", () => {
    renderCard("MeterPro(CO2)", { temperature: 0, humidity: 0, CO2: 650, battery: 95 });
    for (const value of ["Temp", "0.0°C", "Humidity", "0%", "95%"]) expect(screen.getByText(value)).toBeInTheDocument();
    expectReadings("CO2: 650 ppm");
    expect(screen.getByTestId("device-controls")).toHaveAttribute("data-temperature", "0");
  });

  it("keeps both climate labels when only one reading arrives", () => {
    renderCard("Meter", { temperature: 23.5 });
    expect(screen.getByText("23.5°C")).toBeInTheDocument();
    expect(screen.getByText("Humidity")).toBeInTheDocument();
    expect(screen.getByText("—")).toBeInTheDocument();
  });

  it.each(["", "  ", "invalid", NaN, null])("keeps missing climate values distinct from zero (%s)", value => {
    renderCard("MeterPro(CO2)", { temperature: value, humidity: value, CO2: value });
    expect(screen.getAllByText("—")).toHaveLength(2);
    expect(screen.queryByText(/ppm/)).toBeNull();
  });

  it.each([null, "", "  "])("does not convert missing humidifier values (%s) to zero", value => {
    renderCard("Humidifier", { temperature: value, humidity: value });
    expectReadings("Temp: —", "Humidity: —");
  });

  it.each([" 0 ", 20, 21, 100])("keeps valid battery levels in the header (%s)", battery => {
    renderCard("Curtain3", { battery });
    expect(screen.getByRole("img", { name: `Battery: ${Number(battery)}%` })).toBeInTheDocument();
  });

  it.each([-1, 101, " ", "invalid"])("omits an invalid battery level (%s)", battery => {
    renderCard("Curtain3", { battery });
    expect(screen.queryByText(/Battery:/)).toBeNull();
    expect(screen.queryByLabelText(/Battery:/)).toBeNull();
  });

  it.each(["Curtain3", "Smart Lock", "Battery Circulator Fan"])(
    "does not move an unavailable battery into the body for %s", type => {
      renderCard(type, { battery: null });
      expect(screen.queryByText(/Battery:/)).toBeNull();
      expect(screen.queryByLabelText(/Battery:/)).toBeNull();
    }
  );

  it("shows the actual RGB value without a hover or a color guess", () => {
    renderCard("Color Bulb", { color: "18:52:86", power: "unknown", brightness: 0 });
    expectReadings("Color: 18:52:86", "Power: unknown", "Brightness: 0%");
  });

  it.each(["Humidifier2", "Evaporative Humidifier", "Evaporative Humidifier (Auto-refill)"])("labels the %s readings, including false values", deviceType => {
    renderCard(deviceType, { power: "on", humidity: 45, mode: 2, drying: false, childLock: false, filterElement: 85 });
    expectReadings("Humidity: 45%", "Mode: Level 3", "Filter drying: Stopped", "Child Lock: Off");
    expect(screen.queryByText(/^Filter:/)).toBeNull();
    expect(screen.getByRole("img", { name: "Power: On" })).toBeInTheDocument();
  });

  it.each([
    ["ja", true, "チャイルドロック: オン", "オン"],
    ["ja", false, "チャイルドロック: オフ", "オフ"],
    ["en", true, "Child Lock: On", "On"],
    ["en", false, "Child Lock: Off", "Off"],
  ] as const)("shows the Humidifier child lock in %s for %s on both screens", (language, childLock, reading, expected) => {
    renderCard("Humidifier", { childLock }, language);
    expectReadings(reading);
    const [field] = getDetailReadings("Humidifier", { childLock });
    expect(translate(language, String(field.value))).toBe(expected);
  });

  it("separates the English drying mode and filter activity labels", () => {
    renderCard("Humidifier2", { mode: 8, drying: false });
    expectReadings("Mode: Drying mode", "Filter drying: Stopped");
  });

  it("distinguishes the selected drying mode from active filter drying", () => {
    renderCard("Humidifier2", { power: "off", humidity: 45, mode: 8, drying: false, childLock: false }, "ja");
    expectReadings("湿度: 45%", "モード: 内部乾燥", "フィルター乾燥: 停止中", "チャイルドロック: オフ");
    expect(screen.queryByText(/除湿/)).toBeNull();
  });

  it("keeps unknown modes visible and does not infer drying from the mode code", () => {
    renderCard("Humidifier2", { mode: 99, drying: true }, "ja");
    expectReadings("モード: 99", "フィルター乾燥: 運転中");
  });

  it.each(["Ceiling Light", "Ceiling Light Pro"])("labels brightness and color temperature on %s", deviceType => {
    renderCard(deviceType, { power: "off", brightness: 80, colorTemperature: 6500 });
    expectReadings("Brightness: 80%", "ColorTemp: 6500K");
    expect(screen.getByRole("img", { name: "Power: Off" })).toBeInTheDocument();
  });

  it.each([[true, "On"], [false, "Off"], ["on", "On"], ["off", "Off"]] as const)(
    "keeps the RGBICWW ceiling light power indicator for %s", (power, expected) => {
      renderCard("RGBICWW Ceiling Light", { power });
      expect(screen.getByRole("img", { name: `Power: ${expected}` })).toBeInTheDocument();
      expect(getDetailReadings("RGBICWW Ceiling Light", { power })[0].value).toBe(expected);
    }
  );

  it.each([["partial", "Partially on"], ["newState", "newState"]])("preserves the separate %s power state", (power, expected) => {
    renderCard("RGBICWW Ceiling Light", { power });
    expectReadings(`Power: ${expected}`);
    expect(getDetailReadings("RGBICWW Ceiling Light", { power })[0].value).toBe(expected);
  });

  it("keeps main and color light readings distinct", () => {
    renderCard("RGBICWW Ceiling Light", {
      power: "on", mainLightPower: "on", mainLightBrightness: 42, mainLightColorTemp: 3500,
      colorLightPower: "off", colorLightBrightness: 20, colorLightRGB: "20:30:40",
    });
    expect(screen.getByLabelText("Power: On")).toBeInTheDocument();
    expectReadings("Main Light: on", "Color Light: off", "Main Light Brightness: 42%",
      "Main Light Color Temperature: 3500K", "Color Light Brightness: 20%", "Color Light RGB: 20:30:40");
  });

  it.each([[0, "None", "なし"], [1, "Detected", "検知"], [" 1 ", "Detected", "検知"], [" 0 ", "None", "なし"],
    [2, "2", "2"], [" ", "—", "—"]] as const)(
    "uses the same water detector result on cards and details for code %s", (status, expected, ja) => {
      renderCard("Water Detector", { status });
      expectReadings(`Leak: ${expected}`);
      if (expected === "Detected") expect(screen.getByText("Leak: Detected").closest(".MuiChip-root")).toHaveClass("MuiChip-colorError");
      const field = getStatusFieldsForDevice("Water Detector").find(f => f.key === "status");
      expect(translate("ja", field?.formatter?.(status) ?? "")).toBe(ja);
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

      expectReadings("Current power: 38.5 W", "Current: 500 mA");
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
