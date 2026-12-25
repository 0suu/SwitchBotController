import {
  findRemoteDefinition,
  deviceDefinitions,
  findDeviceDefinition,
  getStatusFieldsForDevice,
  officialDeviceTypes,
  shouldHideDevice,
  supportsDeviceStatus,
  supportsEnvironmentStatus,
  supportsOnOffConfirmation,
} from "./deviceDefinitions";

const officialApiDeviceTypes = [
  "Bot",
  "AI Hub",
  "Hub 2",
  "Hub 3",
  "Hub 4",
  "Hub",
  "Hub Plus",
  "Hub Mini",
  "Keypad",
  "Keypad Touch",
  "Keypad Vision",
  "Keypad Vision Pro",
  "Smart Lock",
  "Lock Lite",
  "Smart Lock Pro",
  "Smart Lock Pro Wifi",
  "Smart Lock Ultra",
  "Smart Lock Ultra Max",
  "Lock Vision",
  "Lock Vision Pro",
  "Video Doorbell",
  "Vision Doorbell",
  "Blind Tilt",
  "Curtain",
  "Curtain3",
  "Curtain4",
  "Roller Shade",
  "Contact Sensor",
  "Meter",
  "MeterPlus",
  "MeterPro",
  "MeterPro(CO2)",
  "Motion Sensor",
  "WoIOSensor",
  "Presence Sensor",
  "Water Detector",
  "Candle Warmer Lamp",
  "Ceiling Light",
  "Ceiling Light Pro",
  "Color Bulb",
  "Floor Lamp",
  "RGBIC Neon Rope Light",
  "RGBIC Neon Wire Rope Light",
  "RGBICWW Floor Lamp",
  "RGBICWW Strip Light",
  "Strip Light",
  "Strip Light 3",
  "RGBICWW Light Bars",
  "Permanent Outdoor Lights",
  "RGBICWW Ceiling Light",
  "Robot Vacuum Cleaner S10",
  "Robot Vacuum Cleaner S20",
  "Robot Vacuum Cleaner S30",
  "Robot Vacuum Cleaner K10+ Pro Combo",
  "Robot Vacuum Cleaner K20 Plus Pro",
  "K20+ Pro",
  "K10+",
  "K10+ Pro",
  "Robot Vacuum Cleaner S1",
  "Robot Vacuum Cleaner S1 Plus",
  "Robot Vacuum Cleaner K11+",
  "Robot Vacuum Cleaner K11 Plus Pro",
  "Air Purifier PM2.5",
  "Air Purifier Table PM2.5",
  "Air Purifier Table VOC",
  "Air Purifier VOC",
  "Battery Circulator Fan",
  "Circulator Fan",
  "Humidifier2",
  "Home Climate Panel",
  "Humidifier",
  "Smart Radiator Thermostat",
  "Standing Fan",
  "Battery Circulator Fan 2 Pro",
  "Garage Door Opener",
  "Outdoor Plug (EU)",
  "Plug",
  "Plug Mini (EU)",
  "Plug Mini (IT)",
  "Plug Mini (JP)",
  "Plug Mini (US)",
  "Relay Switch 1",
  "Relay Switch 1PM",
  "Relay Switch 2PM",
  "Indoor Cam",
  "Pan/Tilt Cam",
  "Pan/Tilt Cam 2K",
  "Pan/Tilt Cam Plus 2K",
  "Pan/Tilt Cam Plus 3K",
  "Outdoor PTC 3K",
  "Outdoor Pan/Tilt Cam 3K",
  "Solar Pan/Tilt Cam 2K",
  "Remote",
  "AI Art Frame",
  "AI Art Frame 2",
  "WeatherStation",
  "Weather Station",
  "Video Doorbell Add-on Monitor",
  "Kata Friends",
  "AI MindClip",
  "remote with screen",
  "Wallet Finder Card",
];

describe("device definitions", () => {
  it.each(officialApiDeviceTypes)("recognizes the official deviceType %s exactly", (deviceType) => {
    expect(findDeviceDefinition(deviceType)).toBeDefined();
  });

  it.each([
    ["Curtain 3", "Curtain3"], ["Curtain 4", "Curtain4"],
    ["Lock", "Smart Lock"], ["Lock Pro", "Smart Lock Pro"], ["Lock Ultra", "Smart Lock Ultra"],
    ["WoLockLite", "Lock Lite"], ["WoKeypad", "Keypad"], ["WoKeypadTouch", "Keypad Touch"],
    ["WoHub2", "Hub 2"], ["WoHub3", "Hub 3"], ["Universal Remote", "remote with screen"],
    ["RGBIC Wire Neon Rope Light", "RGBIC Neon Wire Rope Light"],
    ["WoLockProWifi", "Smart Lock Pro Wifi"], ["WoPlugJP", "Plug Mini (JP)"],
    ["Evaporative Humidifier", "Humidifier2"], ["Evaporative Humidifier (Auto-refill)", "Humidifier2"],
    ["Smart Radiato Thermostat", "Smart Radiator Thermostat"],
    ["Fan", "Circulator Fan"], ["Standing Circulator Fan", "Standing Fan"],
    ["Multitasking Household Robot", "Robot Vacuum Cleaner K20 Plus Pro"],
    ["K10+ Pro Combo", "Robot Vacuum Cleaner K10+ Pro Combo"],
    ["Floor Cleaning Robot S10", "Robot Vacuum Cleaner S10"],
    ["Floor Cleaning Robot S20", "Robot Vacuum Cleaner S20"], ["S20", "Robot Vacuum Cleaner S20"],
    ["K11+", "Robot Vacuum Cleaner K11+"], ["Robot Vacuum Cleaner K11 Plus", "Robot Vacuum Cleaner K11+"],
    ["WoCeiling", "Ceiling Light"], ["WoCeilingPro", "Ceiling Light Pro"],
    ["RGBICWW Floor Light", "RGBICWW Floor Lamp"], ["RGBICWW Strip", "RGBICWW Strip Light"],
    ["RGBIC Rope", "RGBIC Neon Rope Light"], ["LED Strip Light 3", "Strip Light 3"], ["Bulb", "Color Bulb"],
    ["Water Leak Detector", "Water Detector"], ["Meter Plus", "MeterPlus"], ["Meter Pro", "MeterPro"],
    ["Meter Pro CO2", "MeterPro(CO2)"], ["Meter Pro (CO2)", "MeterPro(CO2)"],
    ["Outdoor Meter", "WoIOSensor"], ["Pan Tilt Cam", "Pan/Tilt Cam"],
  ])("resolves %s to the exact profile of %s", (alias, apiType) => {
    const profile = findDeviceDefinition(apiType);
    expect(profile).toBeDefined();
    expect(findDeviceDefinition(" " + alias.toUpperCase() + " ")).toBe(profile);
  });

  it("keeps regionless Plug Mini and original Smart Fan independent of newer variants", () => {
    const mini = findDeviceDefinition("Plug Mini");
    expect(mini?.commands?.map(item => item.command)).toEqual(["turnOn", "turnOff", "toggle"]);
    expect(mini?.statusFields?.map(item => item.key)).toEqual(["power", "switchStatus"]);
    expect(supportsOnOffConfirmation("Plug Mini")).toBe(true);
    expect(supportsEnvironmentStatus("Plug Mini")).toBe(true);
    expect(findDeviceDefinition("Smart Fan")?.commands?.map(item => item.command))
      .toEqual(["turnOn", "turnOff", "setAllStatus"]);
    expect(getStatusFieldsForDevice("Smart Fan").map(field => field.key)).toContain("speed");
    expect(supportsDeviceStatus("Smart Fan")).toBe(true);
  });

  it("has no ambiguous exact aliases", () => {
    const owners = new Map<string, string>();
    for (const definition of deviceDefinitions) {
      for (const alias of definition.matchers) {
        const normalized = alias.trim().toLowerCase();
        expect(owners.has(normalized)).toBe(false);
        owners.set(normalized, definition.key);
      }
    }
  });

  it("does not classify a longer unknown model by substring", () => {
    expect(findDeviceDefinition("Robot Vacuum Cleaner S100")).toBeUndefined();
    expect(findDeviceDefinition("Hub 40")).toBeUndefined();
    for (const name of ["Robot Vacuum Cleaner", "Lockbox", "Smart Fan Plus", "Plug Mini (XX)", "S200", "Meter Pro XL", "RGBIC Rope Max"]) {
      expect(findDeviceDefinition(name)).toBeUndefined();
      expect(supportsDeviceStatus(name)).toBe(false);
      expect(shouldHideDevice(name)).toBe(false);
    }
    expect(findDeviceDefinition(undefined)).toBeUndefined();
  });

  it("uses official status endpoint support for polling", () => {
    expect(supportsDeviceStatus("Pan/Tilt Cam")).toBe(false);
    expect(supportsDeviceStatus("Indoor Cam")).toBe(false);
    expect(supportsDeviceStatus("Pan/Tilt Cam Plus 3K")).toBe(true);
    expect(supportsDeviceStatus("remote with screen")).toBe(true);
    expect(supportsDeviceStatus("Meter", true)).toBe(false);
    expect(supportsDeviceStatus(undefined)).toBe(false);
  });

  it("exposes environment devices by API capabilities", () => {
    expect(supportsEnvironmentStatus("Hub 4")).toBe(true);
    expect(supportsEnvironmentStatus("WeatherStation")).toBe(true);
    expect(supportsEnvironmentStatus("WoIOSensor")).toBe(true);
    expect(supportsEnvironmentStatus("Plug Mini (JP)")).toBe(true);
    expect(supportsEnvironmentStatus("Plug")).toBe(false);
    expect(supportsEnvironmentStatus("Meter", true)).toBe(false);
  });

  it("restricts confirmation state to physical plugs and bots", () => {
    expect(supportsOnOffConfirmation("Bot")).toBe(true);
    expect(supportsOnOffConfirmation("Plug")).toBe(true);
    expect(supportsOnOffConfirmation("Bot", true)).toBe(false);
    expect(supportsOnOffConfirmation("Curtain")).toBe(false);
  });

  it("keeps simple power commands ordered and separate from model-specific actions", () => {
    const actions = (type: string) => findDeviceDefinition(type)?.commands?.map(({ command }) => command);
    expect(actions("Plug")).toEqual(["turnOn", "turnOff"]);
    expect(actions("Plug Mini (JP)")).toEqual(["turnOn", "turnOff", "toggle"]);
    expect(actions("Relay Switch 1PM")?.slice(0, 4)).toEqual(["turnOn", "turnOff", "toggle", "setMode"]);
    expect(actions("Color Bulb")?.slice(0, 4)).toEqual(["turnOn", "turnOff", "toggle", "setBrightness"]);
  });

  it("keeps Relay Switch 2PM channel targeting fixed and unique", () => {
    const commands = findDeviceDefinition("Relay Switch 2PM")?.commands ?? [];
    const channelCommands = commands.filter((command) => command.fixedParameter !== undefined);
    expect(channelCommands.map((command) => command.id)).toEqual([
      "turnOn:1",
      "turnOn:2",
      "turnOff:1",
      "turnOff:2",
      "toggle:1",
      "toggle:2",
    ]);
    expect(channelCommands.map((command) => command.fixedParameter)).toEqual(["1", "2", "1", "2", "1", "2"]);
    expect(new Set(channelCommands.map((command) => command.id)).size).toBe(6);
    expect(getStatusFieldsForDevice("Relay Switch 2PM").map((field) => field.key)).toEqual([
      "switch1Status",
      "switch2Status",
      "switch1Voltage", "switch2Voltage", "switch1Power", "switch2Power",
      "switch1UsedElectricity", "switch2UsedElectricity",
      "switch1ElectricCurrent", "switch2ElectricCurrent",
      "online", "calibrate", "position", "isStuck",
    ]);
  });

  it("uses the specific control family and command values for newer devices", () => {
    expect(findDeviceDefinition("Blind Tilt")?.controlFamily).toBeUndefined();
    expect(findDeviceDefinition("Blind Tilt")?.commands?.map((command) => command.command)).toContain("fullyOpen");
    expect(findDeviceDefinition("Robot Vacuum Cleaner S10")?.key).toBe("vacuumS10S20");
    expect(findDeviceDefinition("Robot Vacuum Cleaner S10")?.commands?.map((command) => command.command)).toContain("startClean");
    expect(findDeviceDefinition("RGBICWW Ceiling Light")?.commands?.map((command) => command.command)).toContain("setMainLightBrightness");
    expect(findDeviceDefinition("Battery Circulator Fan 2 Pro")?.commands?.find((command) => command.command === "setNightLightMode")?.parameter).toMatchObject({
      type: "enum",
      options: [{ value: "off" }, { value: "0" }, { value: "1" }],
    });
  });

  it("shows unknown-state placeholders without inventing an off or dry reading", () => {
    const humidifierWater = getStatusFieldsForDevice("Humidifier").find((field) => field.key === "lackWater");
    const hubMotion = getStatusFieldsForDevice("Hub 3").find((field) => field.key === "moveDetected");
    expect(humidifierWater?.formatter?.(undefined)).toBeUndefined();
    expect(hubMotion?.formatter?.(undefined)).toBeUndefined();
    expect(hubMotion?.formatter?.(false)).toBe("Idle");
  });

  it("keeps read-only devices visible while hiding only explicit types", () => {
    expect(shouldHideDevice("Presence Sensor")).toBe(false);
    expect(shouldHideDevice("Video Doorbell")).toBe(false);
    expect(shouldHideDevice("AI Hub")).toBe(false);
    expect(shouldHideDevice("Hub Plus")).toBe(true);
    expect(shouldHideDevice("Unrecognized Device")).toBe(false);
  });

  it("lists each official type exactly once, separate from compatibility names", () => {
    const aliases = Object.values(officialDeviceTypes).flatMap((types) => [...types]);
    expect(aliases.sort()).toEqual([...officialApiDeviceTypes].sort());
    expect(new Set(aliases).size).toBe(aliases.length);
  });
});

it("uses separate remote controls for DVD, Speaker and custom remote types", () => {
  const commands = (type: string) => findRemoteDefinition(type)?.buttons?.map(button => button.command);
  expect(commands("DVD")).toContain("Play");
  expect(commands("DVD Player")).not.toContain("volumeSub");
  expect(commands("Speaker")).toContain("volumeSub");
  expect(findRemoteDefinition("Others")?.power).toBe(false);
  expect(findRemoteDefinition(" IPTV/Streamer ")?.extra).toBe("channel");
});

it("does not merge independent buttons that call the same API command", () => {
  for (const definition of deviceDefinitions) {
    const ids = (definition.commands ?? []).map(command => command.id ?? command.command);
    expect(new Set(ids).size).toBe(ids.length);
  }
  expect(findDeviceDefinition("Standing Fan")?.commands?.filter(command => command.command === "setOscillation")
    .map(command => command.fixedParameter)).toEqual(["on", "off"]);
  expect(findDeviceDefinition("RGBICWW Ceiling Light")?.commands?.map(c => c.command)).toContain("turnOff");
});

it("lists device-specific fields, including optional statuses available only on some keypad models", () => {
  const fields = (type: string) => getStatusFieldsForDevice(type).map(field => field.key);
  expect(fields("Keypad")).not.toContain("battery");
  expect(fields("Keypad Touch")).toContain("battery");
  expect(fields("Garage Door Opener")).toContain("doorStatus");
  expect(fields("Bot")).toEqual(expect.arrayContaining(["deviceMode", "battery", "power"]));
  expect(fields("Strip Light 3")).toContain("color");
});

it.each([
  ["Blind Tilt", "setPosition", ["up;0", "down; 60", "up;100"], ["left;10", "up;101", "up;3", "up;-2"]],
  ["Relay Switch 2PM", "setMode", ["1;0", "2;3"], ["1;4", "3;0", "1", ""]],
] as const)("validates the text parameter for %s", (model, command, valid, invalid) => {
  const spec = findDeviceDefinition(model)?.commands?.find(c => c.command === command)?.parameter;
  if (spec?.type !== "text") throw Error("Missing parameter");
  for (const value of valid) expect(spec.validate?.(value)).toBe(true);
  for (const value of invalid) expect(spec.validate?.(value)).toBe(false);
});
