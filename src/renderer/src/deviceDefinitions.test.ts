import {
  findRemoteDefinition,
  deviceDefinitions,
  findDeviceDefinition,
  getCommandOptions,
  getStatusFieldsForDevice,
  officialDeviceTypes,
  shouldHideDevice,
  supportsDeviceStatus,
  supportsEnvironmentStatus,
  supportsOnOffConfirmation,
} from "./deviceDefinitions";
import { translate } from "./i18n";

it("has Japanese labels for device operations, choices, instructions and readings", () => {
  const missing = new Set<string>();
  const check = (label?: string) => {
    if (label && label !== "CO2" && translate("ja", label) === label) missing.add(label);
  };
  for (const device of deviceDefinitions) {
    for (const command of device.commands ?? []) {
      check(command.label);
      check(command.description);
      const spec = command.parameter;
      if (spec?.type === "text") check(spec.helperText);
      if (spec?.type === "enum") spec.options.forEach(item => check(item.label));
      if (spec?.type === "range") spec.presets?.forEach(item => check(item.label));
    }
    for (const field of device.statusFields ?? []) {
      check(field.label);
      field.subFields?.forEach(item => check(item.label));
    }
  }
  for (const type of ["air conditioner", "tv", "speaker", "dvd", "fan", "light", "others"]) {
    findRemoteDefinition(type)?.buttons?.forEach(item => check(item.label));
  }
  expect([...missing]).toEqual([]);
});

it("localizes the documented cleaning and task states in Japanese", () => {
  const fields = getStatusFieldsForDevice("Robot Vacuum Cleaner S10");
  const states = {
    workingStatus: ["StandBy", "Clearing", "Paused", "GotoChargeBase", "Charging", "ChargeDone", "Dormant",
      "InTrouble", "InRemoteControl", "InDustCollecting"],
    taskType: ["standBy", "explore", "cleanAll", "cleanArea", "cleanRoom", "fillWater", "deepWashing",
      "backToCharge", "markingWaterBase", "drying", "collectDust", "remoteControl", "cleanWithExplorer",
      "fillWaterForHumi", "markingHumi"],
  };
  for (const [key, codes] of Object.entries(states)) {
    const field = fields.find(item => item.key === key);
    for (const code of codes) {
      const label = field?.formatter?.(code) ?? "";
      expect(translate("ja", label)).toMatch(/[ぁ-んァ-ヶ一-龠]/);
      expect(translate("en", label)).toBeTruthy();
    }
  }
});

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
  it.each([
    ["Robot Vacuum Cleaner S10", "モップ乾燥", "終了", undefined],
    ["S20", "モップ乾燥", "終了", undefined],
    ["Floor Cleaning Robot S30", "モップ乾燥開始", "モップ乾燥停止", "ゴミ収集"],
  ] as const)("labels the self-clean commands for %s", (type, dry, stop, collectDust) => {
    const options = getCommandOptions(type, "selfClean");
    expect(options.map(({ value, label }) => [value, translate("ja", label)]))
      .toEqual([[1, "モップ洗浄"], [2, dry], [3, stop], ...(collectDust ? [[4, collectDust]] : [])]);
  });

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
    expect(hubMotion?.formatter?.(false)).toBe("Not detected");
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

  it("uses documented AI Art Frame choices and status labels", () => {
    for (const deviceType of ["AI Art Frame", "AI Art Frame 2"]) {
      const definition = findDeviceDefinition(deviceType);
      const deletion = definition?.commands?.find(command => command.command === "deleteImage");
      expect(deletion).toMatchObject({ requiresConfirmation: true, sensitive: true, parameter: { type: "enum" } });
      expect(deletion?.parameter?.type === "enum" && deletion.parameter.options.map(({ value }) => value))
        .toEqual(["random", "newest", "oldest"]);
      expect(deletion?.parameter?.type === "enum" && deletion.parameter.defaultValue).toBeUndefined();
      const mode = getStatusFieldsForDevice(deviceType).find(field => field.key === "displayMode");
      expect(mode?.formatter?.(0)).toBe("Static image");
      expect(mode?.formatter?.(1)).toBe("Slideshow");
      expect(mode?.formatter?.(2)).toBe("2");
      const upload = definition?.commands?.find(command => command.command === "uploadImage");
      expect(upload?.parameter).toMatchObject({ type: "text", parseAsJson: true, placeholder: expect.stringContaining('"imageUrl"') });
      expect(upload?.parameter?.type === "text" && upload.parameter.helperText)
        .toContain("exactly one of imageUrl or imageBase64");
    }
  });

  it("maps KATA's documented mode, status, service, and on/off API values", () => {
    const definition = findDeviceDefinition("Kata Friends");
    const command = (name: string) => definition?.commands?.find(item => item.command === name);
    const mode = command("mode")?.parameter;
    expect(mode?.type === "enum" && mode.options.map(({ value }) => value)).toEqual(["Normal", "Standby", "Sleep"]);
    for (const name of ["childLock", "pictureTaking", "snapshots", "talk"]) {
      const parameter = command(name)?.parameter;
      expect(parameter?.type === "enum" && parameter.options.map(({ value }) => value)).toEqual(["on", "off"]);
    }
    const fields = new Map(getStatusFieldsForDevice("Kata Friends").map(field => [field.key, field]));
    expect(fields.get("mode")?.formatter?.("Standby")).toBe("Kata wait mode");
    expect(fields.get("status")?.formatter?.("Welcoming Home")).toBe("Kata welcoming home");
    expect(fields.get("hospitalized")?.label).toBe("Service status");
    expect([0, 1, 2, 3].map(value => fields.get("hospitalized")?.formatter?.(value)))
      .toEqual(["Kata service normal", "Kata service repair", "Kata service maintenance", "Kata service cleaning"]);
    expect(fields.get("status")?.formatter?.("Unknown status")).toBe("Unknown status");
  });

  it("shows MindClip recording and transfer states without implying completion", () => {
    const fields = new Map(getStatusFieldsForDevice("AI MindClip").map(field => [field.key, field]));
    expect(fields.get("chargingStatus")?.formatter?.(0)).toBe("Not charging");
    expect(fields.get("recordingStatus")?.formatter?.(0)).toBe("Not recording");
    expect(fields.get("uploadStatus")?.formatter?.(0)).toBe("Not uploaded");
    expect(fields.get("uploadStatus")?.formatter?.(1)).toBe("Uploading");
    expect(fields.get("hasUntransferredFiles")?.formatter?.(true)).toBe("Untransferred recordings available");
    expect(fields.get("hasUntransferredFiles")?.formatter?.(false)).toBe("No untransferred recordings");
  });

  it("keeps Daily Station custom text private and enforces the official page text constraints", () => {
    const definition = findDeviceDefinition("WeatherStation");
    expect(definition?.commands?.map(command => command.command)).toEqual(["customQuote", "cancelCustom", "customPage", "customPage"]);
    expect(definition?.commands?.map(command => command.id ?? command.command))
      .toEqual(["customQuote", "cancelCustom", "setCustomPage", "clearCustomPage"]);
    const quote = definition?.commands?.find(command => command.command === "customQuote");
    const page = definition?.commands?.find(command => command.command === "customPage" && command.fixedParameter === undefined);
    const clear = definition?.commands?.find(command => command.command === "customPage" && command.fixedParameter === "");
    expect(quote).toMatchObject({ sensitive: true, parameter: { type: "text", required: true } });
    expect(page).toMatchObject({ sensitive: true, parameter: { type: "text", required: true } });
    expect(clear).toMatchObject({ sensitive: true, requiresConfirmation: true, fixedParameter: "" });
    if (page?.parameter?.type !== "text") throw Error("Missing custom page input");
    expect(page.parameter.validate?.("🧡".repeat(75))).toBe(true);
    expect(page.parameter.validate?.("🧡".repeat(76))).toBe(false);
    expect(page.parameter.validate?.("line 1\nline 2")).toBe(false);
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

it("formats numeric strings on both 2PM channels and rejects impossible environment readings", () => {
  const format = (model: string, key: string, value: unknown) =>
    getStatusFieldsForDevice(model).find(field => field.key === key)!.formatter!(value);
  for (const key of ["switch1Power", "switch2Power"]) {
    expect(format("Relay Switch 2PM", key, "0")).toBe("0.0 W");
    expect(format("Relay Switch 2PM", key, "12.5")).toBe("12.5 W");
    expect(format("Relay Switch 2PM", key, "  ")).toBeUndefined();
    expect(format("Relay Switch 2PM", key, "n/a")).toBeUndefined();
  }
  expect(format("Meter", "humidity", "0")).toBe("0%");
  expect(format("Meter", "humidity", 100)).toBe("100%");
  expect(format("Meter", "humidity", -1)).toBe("—");
  expect(format("Meter", "humidity", "101")).toBe("—");
  expect(format("MeterPro(CO2)", "CO2", "0")).toBe("0 ppm");
  expect(format("MeterPro(CO2)", "CO2", -1)).toBeUndefined();
});
