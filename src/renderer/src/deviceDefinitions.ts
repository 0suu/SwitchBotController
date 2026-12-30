import {
  COMMAND_PRESS,
  COMMAND_SET_BRIGHTNESS,
  COMMAND_SET_COLOR,
  COMMAND_SET_COLOR_TEMPERATURE,
  COMMAND_SET_MODE,
  COMMAND_SET_POSITION,
  COMMAND_TOGGLE,
  COMMAND_TURN_OFF,
  COMMAND_TURN_ON,
} from "./constants/commandConstants";
import { hexToRgbParameter } from "./utils/color";
import type { CommandType } from "./constants/commandConstants";

export type ParameterSpec =
  | {
      type: "none";
    }
  | {
      type: "range";
      min: number;
      max: number;
      step?: number;
      unit?: string;
      defaultValue?: number;
      mapValue?: (value: number) => any;
      displayFormatter?: (value: number) => string;
      /** Custom command input may use the same JSON parameter as its dedicated control. */
      parseAsJson?: boolean;
      validateJson?: (value: unknown) => boolean;
      /** Dedicated buttons can send a preset instead of the slider value. */
      presets?: Array<{ label: string; parameter: (value: number) => unknown }>;
    }
  | {
      type: "enum";
      options: Array<{ label: string; value: any }>;
      defaultValue?: any;
      mapValue?: (value: any) => unknown;
    }
  | {
      type: "text";
      defaultValue?: string;
      required?: boolean;
      placeholder?: string;
      helperText?: string;
      parseAsJson?: boolean;
      validateJson?: (value: unknown) => boolean;
      validate?: (value: string) => boolean;
      mapValue?: (value: string) => string;
      multiline?: boolean;
    };

export interface DeviceCommandDefinition {
  /** Unique identity for controls that share an API command name. */
  id?: string;
  label: string;
  command: string;
  description?: string;
  commandType?: CommandType;
  /** API parameter that is fixed by this control and should not be editable. */
  fixedParameter?: any;
  /** Requires an explicit confirmation before a potentially destructive command. */
  requiresConfirmation?: boolean;
  /** Contains user credentials or sensitive user-entered values. */
  sensitive?: boolean;
  /** Render this command alongside a dedicated panel. */
  supplemental?: boolean;
  parameter?: ParameterSpec;
}

export interface DeviceStatusField {
  detailOnly?: boolean;
  key: string;
  label?: string;
  unit?: string;
  formatter?: (value: any, fullStatus?: Record<string, any>, deviceType?: string) => string | undefined;
  /** Expand structured API values into separate readings on the detail screen. */
  subFields?: DeviceStatusField[];
}

export interface DeviceDefinition {
  key: string;
  /** Exact SwitchBot API deviceType names and documented legacy aliases. */
  matchers: readonly string[];
  /** Compatibility profiles without a current model to show in the demo. */
  legacyOnly?: boolean;
  supportsStatus?: boolean;
  supportsEnvironmentStatus?: boolean;
  requiresOnOffConfirmation?: boolean;
  controlFamily?: "bot" | "plug" | "curtain" | "lock" | "ceilingLight" | "lighting" | "rgbLighting" | "humidifier" | "evaporativeHumidifier" | "fan" | "vacuumBasic";
  icon?: "sensors" | "hub" | "light" | "plug" | "climate" | "bot" | "curtain" | "shade" | "lock"
    | "garage" | "fan" | "vacuum" | "keypad" | "remote" | "camera" | "doorbell" | "frame"
    | "mic" | "pet" | "leak" | "contact" | "motion" | "purifier" | "thermostat" | "humidifier";
  commands?: DeviceCommandDefinition[];
  statusFields?: DeviceStatusField[];
  ignoredStatusKeys?: string[];
  hide?: boolean;
}

export const normalizeDeviceType = (deviceType?: string) => typeof deviceType === "string" ? deviceType.trim().toLowerCase() : "";

const rgbParameter: ParameterSpec = {
  type: "text", defaultValue: "#ffffff", required: true, placeholder: "#RRGGBB / R:G:B",
  helperText: "Enter #RRGGBB or R:G:B (0–255).",
  validate: value => {
    if (hexToRgbParameter(value)) return true;
    const channels = value.split(":");
    return channels.length === 3 && channels.every(channel => /^\d{1,3}$/.test(channel) && Number(channel) <= 255);
  },
  mapValue: value => hexToRgbParameter(value) ?? value,
};

/** Exact API deviceType values documented by SwitchBot API v1.1. */
export const officialDeviceTypes = {
  bot: ["Bot"],
  curtain: ["Curtain", "Curtain3", "Curtain4"],
  blindTilt: ["Blind Tilt"],
  rollerShade: ["Roller Shade"],
  lock: ["Smart Lock", "Smart Lock Pro"],
  lockMatter: ["Smart Lock Pro Wifi"],
  lockUltra: ["Smart Lock Ultra"],
  lockUltraMax: ["Smart Lock Ultra Max"],
  lockLite: ["Lock Lite"],
  plug: ["Plug"],
  outdoorPlug: ["Outdoor Plug (EU)"],
  plugMiniEu: ["Plug Mini (EU)"],
  plugMiniIt: ["Plug Mini (IT)"],
  plugMiniJp: ["Plug Mini (JP)"],
  plugMiniUs: ["Plug Mini (US)"],
  relaySwitchSingle: ["Relay Switch 1"],
  relaySwitchSinglePm: ["Relay Switch 1PM"],
  relaySwitchDual: ["Relay Switch 2PM"],
  garageDoor: ["Garage Door Opener"],
  humidifier: ["Humidifier"],
  evaporativeHumidifier: ["Humidifier2"],
  airPurifier: ["Air Purifier PM2.5", "Air Purifier Table PM2.5", "Air Purifier Table VOC", "Air Purifier VOC"],
  smartRadiator: ["Smart Radiator Thermostat"],
  fan: ["Battery Circulator Fan", "Circulator Fan", "Standing Fan"],
  fan2Pro: ["Battery Circulator Fan 2 Pro"],
  vacuumBasic: ["Robot Vacuum Cleaner S1", "Robot Vacuum Cleaner S1 Plus", "K10+", "K10+ Pro"],
  vacuumAdvancedK20: ["Robot Vacuum Cleaner K20 Plus Pro", "K20+ Pro"],
  vacuumAdvancedK10Combo: ["Robot Vacuum Cleaner K10+ Pro Combo"],
  vacuumS10S20: ["Robot Vacuum Cleaner S10", "Robot Vacuum Cleaner S20"],
  vacuumS30: ["Robot Vacuum Cleaner S30"],
  vacuumK11: ["Robot Vacuum Cleaner K11+", "Robot Vacuum Cleaner K11 Plus Pro"],
  ceilingLight: ["Ceiling Light", "Ceiling Light Pro"],
  floorLamp: ["Floor Lamp"],
  rgbicwwFloorLamp: ["RGBICWW Floor Lamp"],
  stripLight: ["Strip Light"],
  rgbicwwStripLight: ["RGBICWW Strip Light"],
  stripLight3: ["Strip Light 3"],
  colorBulb: ["Color Bulb"],
  waterLeak: ["Water Detector"],
  meter: ["Meter", "MeterPlus", "MeterPro", "WoIOSensor"],
  meterCo2: ["MeterPro(CO2)"],
  hub2: ["Hub 2"],
  hub3: ["Hub 3"],
  hub4: ["Hub 4"],
  videoDoorbell: ["Video Doorbell"],
  visionDoorbell: ["Vision Doorbell"],
  keypad: ["Keypad"],
  keypadWithBattery: ["Keypad Touch", "Keypad Vision", "Keypad Vision Pro"],
  lockVision: ["Lock Vision", "Lock Vision Pro"],
  motionSensor: ["Motion Sensor"],
  contactSensor: ["Contact Sensor"],
  presenceSensor: ["Presence Sensor"],
  remoteButton: ["Remote"],
  universalRemote: ["remote with screen"],
  camera: ["Pan/Tilt Cam Plus 3K"],
  outdoorCamera3K: ["Outdoor PTC 3K", "Outdoor Pan/Tilt Cam 3K"],
  solarCamera2K: ["Solar Pan/Tilt Cam 2K"],
  cameraNoStatus: ["Indoor Cam", "Pan/Tilt Cam", "Pan/Tilt Cam 2K", "Pan/Tilt Cam Plus 2K"],
  weatherStation: ["WeatherStation", "Weather Station"],
  homeClimatePanel: ["Home Climate Panel"],
  candleWarmer: ["Candle Warmer Lamp"],
  rgbNeonRope: ["RGBIC Neon Rope Light", "RGBIC Neon Wire Rope Light"],
  rgbicwwLightBars: ["RGBICWW Light Bars"],
  permanentOutdoorLights: ["Permanent Outdoor Lights"],
  rgbicwwCeilingLight: ["RGBICWW Ceiling Light"],
  videoDoorbellAddonMonitor: ["Video Doorbell Add-on Monitor"],
  aiHub: ["AI Hub"],
  legacyHub: ["Hub", "Hub Plus", "Hub Mini"],
  aiArtFrame: ["AI Art Frame"],
  aiArtFrame2: ["AI Art Frame 2"],
  kataFriends: ["Kata Friends"],
  aiMindClip: ["AI MindClip"],
  walletFinder: ["Wallet Finder Card"],
} as const;

export function normalizeStatusValue(value: unknown) {
  return typeof value === "string" ? value.trim() || undefined : value ?? undefined;
}

// Keep enum meanings local to a device. Unknown firmware values stay visible.
function statusLabels(labels: Record<string, string>) {
  const byCode = new Map(Object.entries(labels));
  return (value: unknown) => {
    if (value == null) return undefined;
    const code = String(value);
    return byCode.get(code) ?? code;
  };
}

function numericReading(value: unknown) {
  const number = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return typeof number === "number" && Number.isFinite(number) ? number : undefined;
}

const lightEffectNames = [
  "Romance",
  "Vitality",
  "Heartthrob",
  "Party",
  "Dynamic",
  "Mystery",
  "Lightning",
  "Rock",
  "Starlight",
  "Valentine's Day",
  "Dream",
  "Alarm",
  "Fireworks",
  "Waves",
  "Christmas",
  "Rainbow",
  "Game",
  "Halloween",
  "Meditation",
  "Starlit Sky",
  "Sleep",
  "Film",
  "Sunrise",
  "Sunset",
  "New Year",
  "Cherry Blossom",
];
const lightEffectOptions = lightEffectNames.map((label, value) => ({
  label: `Light Effect ${value}: ${label}`,
  value,
}));

const lightEffectParameter = (defaultValue?: number): ParameterSpec => ({
  type: "enum",
  options: lightEffectOptions,
  ...(defaultValue === undefined ? {} : { defaultValue }),
  mapValue: effectId => ({ effectId }),
});

// Old drafts used free-form JSON for lighting effects and booleans for KATA's child lock.
export function optionFor(command: string, spec: Extract<ParameterSpec, { type: "enum" }>, raw: unknown) {
  let value = raw ?? spec.defaultValue;
  if (command === "setLightEffect" && typeof value === "string" && value.trimStart().startsWith("{")) {
    try {
      const effect = JSON.parse(value);
      if (typeof effect.effectId !== "number" || Object.keys(effect).length !== 1) return undefined;
      value = effect.effectId;
    } catch {
      return undefined;
    }
  }
  if (command === "childLock" && typeof value === "boolean") value = value ? "on" : "off";
  if (value == null || typeof value === "object") return undefined;
  return spec.options.find(option => String(option.value) === String(value));
}

const positionAtEndpoints = (openAtZero: boolean) => (value: unknown) => {
  const position = numericReading(value);
  if (position === 0) return openAtZero ? "Fully open (0%)" : "Fully closed (0%)";
  if (position === 100) return openAtZero ? "Fully closed (100%)" : "Fully open (100%)";
  return position == null ? undefined : `${position}%`;
};

const batteryField: DeviceStatusField = {
  key: "battery", label: "Battery",
  formatter: value => {
    const level = numericReading(value);
    return level != null && level >= 0 && level <= 100 ? `${level}%` : undefined;
  },
};

// These four codes are bands, not measurements. Other models in the same
// control family (e.g. Curtain4) report percentages directly.
function bandedBattery(codes: number[], preciseModels: string[] = []): DeviceStatusField {
  const precise = new Set(preciseModels.map(normalizeDeviceType));
  return {
    ...batteryField,
    formatter: (value, status, deviceType) => {
      const level = numericReading(value);
      if (level == null) return undefined;
      const index = codes.indexOf(level);
      if (index < 0 || precise.has(normalizeDeviceType(deviceType ?? status?.deviceType))) {
        return batteryField.formatter!(level);
      }
      return ["<10%", "10–20%", "20–60%", "≥60%"][index];
    },
  };
}
const sensorBattery = bandedBattery([10, 20, 60, 100]);

const lockStateField: DeviceStatusField = {
  key: "lockState", label: "Lock state",
  formatter: statusLabels({
    lock: "locked", unlock: "unlocked", jammed: "Jammed",
    locking: "Locking", unlocking: "Unlocking", halfLocked: "Partially locked",
  }),
};
const doorStateField: DeviceStatusField = { key: "doorState", label: "Door", formatter: statusLabels({ close: "closed" }) };
const motionField: DeviceStatusField = {
  key: "moveDetected", label: "Motion", formatter: statusLabels({ true: "Detected", false: "Not detected" }),
};
const lightLevel = (max: number): DeviceStatusField => ({
  key: "lightLevel", label: "Light level",
  formatter: value => value == null ? undefined : `${value}/${max}`,
});

const hours = (value: unknown) => {
  const count = numericReading(value);
  return count == null ? undefined : `${count} h`;
};
const imageExpiry: DeviceStatusField = {
  key: "expireAt", label: "Image URL expires",
  formatter: value => {
    const seconds = numericReading(value);
    if (seconds == null || seconds <= 0) return undefined;
    const date = new Date(seconds * 1000);
    return Number.isFinite(date.getTime()) ? date.toLocaleString() : undefined;
  },
};
const hasImage = (url: unknown) => typeof url === "string" && url.trim().length > 0;
const imageAvailability = (url: unknown) => hasImage(url) ? "Available" : "None";
const latestImage: DeviceStatusField = {
  key: "latestImage", label: "Latest Image",
  formatter: value => value == null ? undefined : imageAvailability(value.imageUrl),
  subFields: [{ key: "imageUrl", label: "Latest Image", formatter: imageAvailability }, imageExpiry],
};
const cameraImageFields: DeviceStatusField[] = [
  latestImage,
  { key: "imageUrl", label: "Latest Image", formatter: value => value == null ? undefined : imageAvailability(value) },
  imageExpiry,
];

// Some camera responses include both forms. Keep a single URL with its own expiry.
export function mergeCameraImageFields(definition: DeviceDefinition | undefined, status: Record<string, unknown>) {
  if (!definition?.statusFields?.includes(latestImage)) return status;
  const nested = isObject(status.latestImage) ? status.latestImage : undefined;
  const nestedUrl = nested?.imageUrl;
  const flatUrl = status.imageUrl;
  if (!nested && flatUrl == null) return status;

  const { latestImage: _latestImage, imageUrl: _imageUrl, expireAt, ...rest } = status;
  if (nested && (hasImage(nestedUrl) || !hasImage(flatUrl))) {
    const flatExpiryMatchesImage = !hasImage(flatUrl) || flatUrl === nestedUrl;
    const image = nested.expireAt == null && expireAt != null && flatExpiryMatchesImage
      ? { ...nested, expireAt }
      : nested;
    return { ...rest, latestImage: image };
  }
  return { ...rest, latestImage: { imageUrl: flatUrl, ...(expireAt == null ? {} : { expireAt }) } };
}

const temperatureField: DeviceStatusField = {
  key: "temperature", label: "Temp", unit: "°C",
  formatter: value => {
    const temperature = numericReading(value);
    return temperature == null ? "—" : `${temperature.toFixed(1)}°C`;
  },
};

const humidityField: DeviceStatusField = {
  key: "humidity", label: "Humidity", unit: "%",
  formatter: value => {
    const humidity = numericReading(value);
    return humidity == null || humidity < 0 || humidity > 100 ? "—" : `${humidity}%`;
  },
};
const tempHumidityFields = [temperatureField, humidityField];

const withLightUnit = (unit: "%" | "K") => (value: unknown) => {
  if (value == null) return undefined;
  return /^\d+$/.test(String(value)) ? `${value}${unit}` : String(value);
};

const connectionField: DeviceStatusField = {
  key: "onlineStatus", label: "Connection",
  formatter: value => {
    if (value == null) return undefined;
    if (typeof value === "boolean") return value ? "online" : "offline";
    return String(value);
  },
};
const onlineField = { ...connectionField, key: "online" };

function formatSwitchStatus(value: unknown) {
  if (value == null) return undefined;
  const code = typeof value === "string" ? value.trim().toLowerCase() : value;
  if (code === 1 || code === "1" || code === true || code === "on") return "On";
  if (code === 0 || code === "0" || code === false || code === "off") return "Off";
  return code === "" ? undefined : String(value);
}

function formatWatts(value: unknown) {
  const watts = numericReading(value);
  return watts == null ? undefined : `${watts.toFixed(1)} W`;
}

const wattageField: DeviceStatusField = {
  key: "power", label: "Current power", formatter: formatWatts,
};

// EU/IT plugs and metered relays report watt-minutes, not switch-on duration.
const dailyEnergy: DeviceStatusField = {
  key: "usedElectricity", label: "Energy used today",
  formatter: value => {
    const wattMinutes = numericReading(value);
    return wattMinutes == null ? undefined : `${Number((wattMinutes / 60).toFixed(2))} Wh`;
  },
};

// Plug Mini JP/US report watts as "weight". JP "power" is the switch state.
const plugMiniJpUsFields: DeviceStatusField[] = [
  { key: "voltage", label: "Voltage", formatter: (v) => (typeof v === "number" ? `${v.toFixed(1)} V` : undefined) },
  { ...wattageField, key: "weight" },
  { key: "electricityOfDay", label: "Minutes Used Today", detailOnly: true, formatter: (v) => (typeof v === "number" ? `${v} min` : undefined) },
  { key: "electricCurrent", label: "Current", formatter: (v) => (typeof v === "number" ? `${v} mA` : undefined) },
];

const onOffCommands: DeviceCommandDefinition[] = [
  { label: "Turn On", command: COMMAND_TURN_ON },
  { label: "Turn Off", command: COMMAND_TURN_OFF },
];

const powerCommands: DeviceCommandDefinition[] = [
  ...onOffCommands,
  { label: "Toggle", command: COMMAND_TOGGLE },
];

const relaySwitchMode: DeviceCommandDefinition = {
  label: "Wall switch mode", command: COMMAND_SET_MODE,
  parameter: {
    type: "enum", defaultValue: 0,
    options: [
      { label: "Toggle (follow switch position)", value: 0 },
      { label: "Edge (toggle on every change)", value: 1 },
      { label: "Detached (independent output)", value: 2 },
      { label: "Momentary (push button)", value: 3 },
    ],
  },
};

export function keypadParameterError(command: string, value: unknown) {
  if (command !== "createKey" && command !== "deleteKey") return null;
  if (!isObject(value)) {
    return "Enter all required keypad details before sending.";
  }
  if (command === "deleteKey") {
    const id = value.id;
    const validId =
      (typeof id === "string" && id.trim().length > 0) ||
      (typeof id === "number" && Number.isSafeInteger(id) && id > 0);
    return validId ? null : "Enter a keypad passcode ID before deleting.";
  }

  const nameIsValid = typeof value.name === "string" && value.name.trim().length > 0;
  const passcodeTypeIsValid = typeof value.type === "string" && ["permanent", "timeLimit", "disposable", "urgent"].includes(value.type);
  const passcodeIsValid = typeof value.password === "string" && /^\d{6,12}$/.test(value.password);
  if (!nameIsValid || !passcodeTypeIsValid) {
    return "Enter all required keypad details before sending.";
  }
  if (!passcodeIsValid) {
    return "Enter a 6 to 12 digit keypad passcode.";
  }
  if (value.type === "timeLimit" || value.type === "disposable") {
    const isTenDigitTimestamp = (timestamp: unknown): timestamp is number =>
      typeof timestamp === "number" &&
      Number.isInteger(timestamp) &&
      timestamp >= 1_000_000_000 &&
      timestamp <= 9_999_999_999;
    if (
      !isTenDigitTimestamp(value.startTime) ||
      !isTenDigitTimestamp(value.endTime) ||
      value.endTime <= value.startTime
    ) {
      return "Enter valid 10 digit start and end times for this passcode.";
    }
  }
  return null;
}

export function parseCommandJson(command: string, spec: Extract<ParameterSpec, { type: "text" }>, input: string) {
  let value: unknown;
  try {
    value = JSON.parse(input);
  } catch {
    return { valid: false, message: "Enter valid JSON before sending this command." } as const;
  }
  const error = keypadParameterError(command, value);
  if (error) return { valid: false, message: error } as const;
  if (!isObject(value) || (spec.validateJson && !spec.validateJson(value))) {
    return { valid: false, message: spec.helperText || "Enter a JSON object." } as const;
  }
  return { valid: true, value } as const;
}

const keyManagementCommands: DeviceCommandDefinition[] = [
  {
    label: "Create Key",
    command: "createKey",
    requiresConfirmation: true,
    sensitive: true,
    parameter: {
      type: "text",
      defaultValue: "",
      required: true,
      parseAsJson: true,
      placeholder: '{"name":"...","type":"permanent","password":"..."}',
      helperText: "Use 6–12 digits. For timeLimit (valid during a period) or disposable (single use), set startTime and endTime as 10-digit Unix timestamps in seconds.",
      multiline: true,
    },
  },
  {
    label: "Delete Key",
    command: "deleteKey",
    requiresConfirmation: true,
    sensitive: true,
    parameter: {
      type: "text",
      defaultValue: "",
      required: true,
      parseAsJson: true,
      placeholder: '{"id":"..."}',
    },
  },
];

// Humidifier2 shares codes between setMode and status. Mode 5 uses the chosen
// humidity target, while mode 7 selects a target based on room temperature.
const evaporativeModes = [
  { mode: 7, label: "Humidifier auto mode" },
  { mode: 5, label: "Humidifier humidity mode" },
  { mode: 6, label: "Sleep" },
  { mode: 8, label: "Humidifier drying mode" },
  { mode: 1, label: "Humidifier level 4" },
  { mode: 2, label: "Humidifier level 3" },
  { mode: 3, label: "Humidifier level 2" },
  { mode: 4, label: "Humidifier level 1" },
];

const fanModes = { direct: "Fan Mode Direct", natural: "Fan Mode Natural", sleep: "Sleep" };
const standardFanModes = { ...fanModes, baby: "Baby" };
const proFanModes = { ...fanModes, hurricane: "Fan Mode Turbo" };
const windMode = (modes: Record<string, string>): DeviceCommandDefinition => ({
  label: "Wind Mode", command: "setWindMode",
  parameter: {
    type: "enum", defaultValue: "direct",
    options: Object.entries(modes).map(([value, label]) => ({ label, value })),
  },
});
const chargingField: DeviceStatusField = {
  key: "chargingStatus", label: "Charging status", formatter: statusLabels({ uncharged: "Not charging" }),
};

const vacuumWorkingStatusLabels = {
  StandBy: "Standby", standBy: "Standby", Clearing: "Cleaning", Paused: "Paused",
  GotoChargeBase: "Returning to base", Charging: "Charging", ChargeDone: "Charging complete",
  Dormant: "Dormant", InTrouble: "Vacuum error", InRemoteControl: "Remote control", InDustCollecting: "Collecting dust",
  standby: "Standby", cleaning: "Cleaning", paused: "Paused", returning: "Returning to base",
  error: "Vacuum error", idle: "Standby",
};
const vacuumTaskLabels = {
  standBy: "Standby", explore: "Exploring", cleanAll: "Cleaning all rooms", cleanArea: "Cleaning area",
  cleanRoom: "Cleaning room", fillWater: "Filling water", deepWashing: "Deep washing",
  backToCharge: "Returning to base", markingWaterBase: "Mapping water station", drying: "Drying mop",
  collectDust: "Collecting dust", remoteControl: "Remote control", cleanWithExplorer: "Cleaning while mapping",
  fillWaterForHumi: "Filling humidifier", markingHumi: "Mapping humidifier",
};

const vacuumWorkingField: DeviceStatusField = { key: "workingStatus", label: "Status", formatter: statusLabels(vacuumWorkingStatusLabels) };
const vacuumTaskField: DeviceStatusField = { key: "taskType", label: "Task", formatter: statusLabels(vacuumTaskLabels) };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validEvaporativeHumidifierMode(value: unknown) {
  return isObject(value) &&
    Object.keys(value).length === 2 &&
    positiveInteger(value.mode, 8) &&
    typeof value.targetHumidify === "number" &&
    Number.isInteger(value.targetHumidify) &&
    value.targetHumidify >= 0 &&
    value.targetHumidify <= 100;
}

const positiveInteger = (value: unknown, max: number) =>
  typeof value === "number" && Number.isInteger(value) && value > 0 && value <= max;

function validVacuumSettings(value: unknown, { water = true, maxCycles = 2639999, partial = false, optionalTimes = false } = {}) {
  if (!isObject(value)) return false;
  const { fanLevel, times, waterLevel } = value;
  if (fanLevel === undefined && times === undefined && waterLevel === undefined) return false;
  return ((partial && fanLevel === undefined) || positiveInteger(fanLevel, 4))
    && (((partial || optionalTimes) && times === undefined) || positiveInteger(times, maxCycles))
    && (water ? (partial && waterLevel === undefined) || positiveInteger(waterLevel, 2) : waterLevel === undefined);
}

// K-series use "mop" without a water level at start. S-series use "sweep_mop" with one.
function vacuumStart(mop: "mop" | "sweep_mop", { maxCycles = 2639999, optionalTimes = false } = {}): DeviceCommandDefinition {
  const water = mop === "sweep_mop";
  return {
    label: "Start Clean", command: "startClean",
    parameter: {
      type: "text", required: true, parseAsJson: true,
      defaultValue: water
        ? '{"action":"sweep","param":{"fanLevel":1,"waterLevel":1,"times":1}}'
        : '{"action":"sweep","param":{"fanLevel":1,"times":1}}',
      helperText: !water ? "action sweep/mop, fanLevel 1-4, times 1-2639999"
        : maxCycles === 2639999 ? "action sweep/sweep_mop, fanLevel 1-4, waterLevel 1-2, times 1-2639999"
          : "action sweep/sweep_mop, fanLevel 1-4, waterLevel 1-2, times 1+",
      validateJson: value => isObject(value) && (value.action === "sweep" || value.action === mop)
        && validVacuumSettings(value.param, { water, maxCycles, optionalTimes }),
    },
  };
}

function vacuumChange({ water = true, partial = false, maxCycles = 2639999 } = {}): DeviceCommandDefinition {
  return {
    label: "Change Params", command: "changeParam",
    parameter: {
      type: "text", required: true, parseAsJson: true,
      defaultValue: water ? '{"fanLevel":1,"waterLevel":1,"times":1}' : '{"fanLevel":1,"times":1}',
      helperText: !water ? "fanLevel 1-4, times 1-2639999"
        : maxCycles === 2639999 ? "fanLevel 1-4, waterLevel 1-2, times 1-2639999"
          : "fanLevel 1-4, waterLevel 1-2, times 1+",
      validateJson: value => validVacuumSettings(value, { water, maxCycles, partial }),
    },
  };
}

const artFrameCommands: DeviceCommandDefinition[] = [
  { label: "Next", command: "next" },
  { label: "Previous", command: "previous" },
  {
    label: "Delete Image", command: "deleteImage", requiresConfirmation: true, sensitive: true,
    parameter: {
      type: "enum",
      options: [
        { label: "Delete a random image", value: "random" },
        { label: "Delete the newest image", value: "newest" },
        { label: "Delete the oldest image", value: "oldest" },
      ],
    },
  },
  {
    label: "Upload Image", command: "uploadImage",
    parameter: {
      type: "text", required: true, parseAsJson: true,
      placeholder: '{"imageUrl":"https://example.com/photo.jpg"}',
      validateJson: value => {
        if (!isObject(value) || ("imageUrl" in value) === ("imageBase64" in value)) return false;
        try {
          if (typeof value.imageUrl === "string") {
            // URL strips tabs and line breaks, but the API receives the original string.
            if (/\p{Cc}/u.test(value.imageUrl)) return false;
            return ["https:", "http:"].includes(new URL(value.imageUrl).protocol);
          }
          if (typeof value.imageBase64 !== "string") return false;
          const data = value.imageBase64.replace(/^data:image\/[\w.+-]+;base64,/i, "");
          return atob(data).length > 0;
        } catch {
          return false;
        }
      },
      helperText: "Enter exactly one of imageUrl or imageBase64 (data:image/jpeg;base64,…).",
    },
  },
];
const artFrameFields: DeviceStatusField[] = [
  batteryField,
  { key: "displayMode", label: "Display Mode", formatter: statusLabels({ 0: "Static image", 1: "Slideshow" }) },
  { key: "imageUrl", label: "Image URL" },
];
const kataFeatureSwitch: ParameterSpec = {
  type: "enum", options: [{ label: "Enable", value: "on" }, { label: "Disable", value: "off" }],
};

const definitions: DeviceDefinition[] = [
  {
    key: "bot",
    icon: "bot",
    matchers: officialDeviceTypes.bot,
    supportsStatus: true,
    requiresOnOffConfirmation: true,
    controlFamily: "bot",
    commands: [
      { label: "Turn On", command: COMMAND_TURN_ON },
      { label: "Turn Off", command: COMMAND_TURN_OFF },
      { label: "Press", command: COMMAND_PRESS },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      bandedBattery([9, 19, 59, 100]),
      { key: "deviceMode", label: "Mode", detailOnly: true },
    ],
  },
  {
    key: "curtain",
    icon: "curtain",
    matchers: [...officialDeviceTypes.curtain, "Curtain 3", "Curtain 4", "WoCurtain", "WoCurtain3", "WoCurtain4"],
    supportsStatus: true,
    controlFamily: "curtain",
    commands: [
      { label: "Open", command: COMMAND_TURN_ON },
      { label: "Pause", command: "pause" },
      { label: "Close", command: COMMAND_TURN_OFF },
      {
        label: "Set Position",
        command: COMMAND_SET_POSITION,
        description: "Position 0 is fully open and 100 is fully closed.",
        parameter: {
          type: "range",
          min: 0,
          max: 100,
          step: 1,
          defaultValue: 50,
          unit: "%",
          mapValue: (value) => `0,ff,${Math.round(value)}`,
          displayFormatter: (value) => `${Math.round(value)}%`,
        },
      },
    ],
    statusFields: [
      { key: "calibrate", label: "Calibrated", detailOnly: true },
      { key: "group", label: "Group", detailOnly: true },
      { key: "slidePosition", label: "Pos", formatter: positionAtEndpoints(true) },
      { key: "moving", label: "Moving" },
      bandedBattery([5, 15, 40, 80], ["Curtain4", "Curtain 4", "WoCurtain4"]),
    ],
  },
  {
    key: "blindTilt",
    icon: "shade",
    matchers: officialDeviceTypes.blindTilt,
    supportsStatus: true,
    commands: [
      {
        label: "Set Position",
        command: COMMAND_SET_POSITION,
        parameter: {
          type: "text",
          defaultValue: "up;100",
          validate: value => /^(up|down);\s*(?:100|[1-9]?[02468])$/.test(value),
          placeholder: "direction;position (e.g. up;60)",
          helperText: "direction: up/down, position 0-100 (multiple of 2); 0 fully closed, 100 fully open",
        },
      },
      { label: "Fully Open", command: "fullyOpen" },
      { label: "Close Up", command: "closeUp" },
      { label: "Close Down", command: "closeDown" },
    ],
    statusFields: [
      { key: "calibrate", label: "Calibrated", detailOnly: true },
      { key: "group", label: "Group", detailOnly: true },
      { key: "slidePosition", label: "Pos", formatter: positionAtEndpoints(false) },
      { key: "direction", label: "Dir" },
      { key: "moving", label: "Moving" },
    ],
  },
  {
    key: "rollerShade",
    icon: "shade",
    matchers: officialDeviceTypes.rollerShade,
    supportsStatus: true,
    commands: [
      {
        label: "Set Position",
        command: COMMAND_SET_POSITION,
        description: "Position 0 is fully open and 100 is fully closed.",
        parameter: { type: "range", min: 0, max: 100, defaultValue: 0, displayFormatter: (v) => `${Math.round(v)}%` },
      },
    ],
    statusFields: [
      { key: "calibrate", label: "Calibrated", detailOnly: true },
      { key: "slidePosition", label: "Pos", formatter: positionAtEndpoints(true) },
      { key: "moving", label: "Moving" },
      batteryField,
    ],
  },
  {
    key: "lock",
    icon: "lock",
    matchers: [...officialDeviceTypes.lock, "Lock", "Lock Pro", "WoLock", "WoLockPro"],
    supportsStatus: true,
    controlFamily: "lock",
    commands: [
      { label: "Lock", command: "lock" },
      { label: "Unlock", command: "unlock" },
      { label: "Deadbolt", command: "deadbolt" },
    ],
    statusFields: [
      lockStateField,
      doorStateField,
      bandedBattery([10, 20, 60, 100], ["Smart Lock Pro", "Lock Pro", "WoLockPro"]),
      { key: "calibrate", label: "Calibrated" },
    ],
  },
  {
    key: "lockMatter",
    icon: "lock",
    matchers: [
      ...officialDeviceTypes.lockMatter,
      "Lock Pro Matter Enabled", "WoLock Pro Matter Enabled", "WoLockProWifi",
    ],
    supportsStatus: true,
    controlFamily: "lock",
    commands: [
      { label: "Lock", command: "lock" },
      { label: "Unlock", command: "unlock" },
      { label: "Night Latch Unlock", command: "nightLatchUnlock", supplemental: true, requiresConfirmation: true },
      { label: "Deadbolt", command: "deadbolt" },
    ],
    statusFields: [
      lockStateField,
      doorStateField,
      batteryField,
      connectionField,
      { key: "calibrate", label: "Calibrated" },
    ],
  },
  {
    key: "lockUltra",
    icon: "lock",
    matchers: [...officialDeviceTypes.lockUltra, "Lock Ultra"],
    supportsStatus: true,
    controlFamily: "lock",
    commands: [
      { label: "Lock", command: "lock" },
      { label: "Unlock", command: "unlock" },
      { label: "Deadbolt", command: "deadbolt" },
    ],
    statusFields: [
      lockStateField,
      doorStateField,
      batteryField,
      connectionField,
      { key: "calibrate", label: "Calibrated" },
    ],
  },
  {
    key: "lockUltraMax",
    icon: "lock",
    matchers: [...officialDeviceTypes.lockUltraMax, "Lock Ultra Max"],
    supportsStatus: true,
    controlFamily: "lock",
    commands: [
      { label: "Lock", command: "lock" },
      { label: "Unlock", command: "unlock" },
      { label: "Deadbolt", command: "deadbolt" },
    ],
    statusFields: [
      lockStateField,
      doorStateField,
      batteryField,
      { key: "calibrate", label: "Calibrated" },
    ],
  },
  {
    key: "lockLite",
    icon: "lock",
    matchers: [...officialDeviceTypes.lockLite, "WoLockLite"],
    supportsStatus: true,
    controlFamily: "lock",
    commands: [
      { label: "Lock", command: "lock" },
      { label: "Unlock", command: "unlock" },
      { label: "Deadbolt", command: "deadbolt" },
    ],
    statusFields: [
      lockStateField,
      batteryField,
      { key: "calibrate", label: "Calibrated" },
    ],
  },
  {
    key: "lockVision",
    icon: "lock",
    matchers: officialDeviceTypes.lockVision,
    supportsStatus: true,
    controlFamily: "lock",
    commands: [
      { label: "Lock", command: "lock" },
      { label: "Unlock", command: "unlock" },
      ...keyManagementCommands.map(command => ({ ...command, supplemental: true })),
    ],
    statusFields: [
      lockStateField,
      doorStateField,
      batteryField,
      connectionField,
      { key: "calibrate", label: "Calibrated" },
    ],
  },
  {
    key: "plug",
    icon: "plug",
    matchers: officialDeviceTypes.plug,
    supportsStatus: true,
    requiresOnOffConfirmation: true,
    controlFamily: "plug",
    commands: onOffCommands,
    statusFields: [{ key: "power", label: "Power" }],
  },
  {
    key: "outdoorPlug",
    icon: "plug",
    matchers: officialDeviceTypes.outdoorPlug,
    supportsStatus: true,
    requiresOnOffConfirmation: true,
    controlFamily: "plug",
    commands: powerCommands,
    statusFields: [
      { key: "switchStatus", label: "Switch", formatter: formatSwitchStatus },
      { key: "voltage", label: "Voltage", formatter: (v) => (typeof v === "number" ? `${v.toFixed(1)} V` : undefined) },
      wattageField,
      { key: "electricCurrent", label: "Current", formatter: (v) => (typeof v === "number" ? `${v} mA` : undefined) },
      dailyEnergy,
      connectionField,
    ],
  },
  {
    key: "plugMini",
    legacyOnly: true,
    icon: "plug",
    matchers: ["Plug Mini"],
    supportsStatus: true,
    supportsEnvironmentStatus: true,
    requiresOnOffConfirmation: true,
    controlFamily: "plug",
    commands: powerCommands,
    // Without the region, power may be a switch state or a numeric reading.
    statusFields: [
      { key: "power", label: "Power", formatter: value => formatWatts(value) ?? value },
      { key: "switchStatus", label: "Switch", formatter: formatSwitchStatus },
    ],
  },
  {
    key: "plugMiniEu",
    icon: "plug",
    matchers: [...officialDeviceTypes.plugMiniEu, "WoPlugEU"],
    supportsStatus: true,
    supportsEnvironmentStatus: true,
    requiresOnOffConfirmation: true,
    controlFamily: "plug",
    commands: powerCommands,
    statusFields: [
      { key: "switchStatus", label: "Switch", formatter: formatSwitchStatus },
      { key: "voltage", label: "Voltage", formatter: (v) => (typeof v === "number" ? `${v.toFixed(1)} V` : undefined) },
      wattageField,
      { key: "electricCurrent", label: "Current", formatter: (v) => (typeof v === "number" ? `${v} mA` : undefined) },
      dailyEnergy,
    ],
  },
  {
    key: "plugMiniIt",
    icon: "plug",
    matchers: officialDeviceTypes.plugMiniIt,
    supportsStatus: true,
    supportsEnvironmentStatus: true,
    requiresOnOffConfirmation: true,
    controlFamily: "plug",
    commands: powerCommands,
    statusFields: [
      { key: "switchStatus", label: "Switch", formatter: formatSwitchStatus },
      { key: "voltage", label: "Voltage", formatter: (v) => (typeof v === "number" ? `${v.toFixed(1)} V` : undefined) },
      wattageField,
      { key: "electricCurrent", label: "Current", formatter: (v) => (typeof v === "number" ? `${v} mA` : undefined) },
      dailyEnergy,
      connectionField,
    ],
  },
  {
    key: "plugMiniJp",
    icon: "plug",
    matchers: [...officialDeviceTypes.plugMiniJp, "WoPlugJP"],
    supportsStatus: true,
    supportsEnvironmentStatus: true,
    requiresOnOffConfirmation: true,
    controlFamily: "plug",
    commands: powerCommands,
    statusFields: [{ key: "power", label: "Power" }, ...plugMiniJpUsFields],
  },
  {
    key: "plugMiniUs",
    icon: "plug",
    matchers: [...officialDeviceTypes.plugMiniUs, "WoPlugUS"],
    supportsStatus: true,
    supportsEnvironmentStatus: true,
    requiresOnOffConfirmation: true,
    controlFamily: "plug",
    commands: powerCommands,
    statusFields: plugMiniJpUsFields,
  },
  {
    key: "relaySwitchSingle",
    icon: "plug",
    matchers: officialDeviceTypes.relaySwitchSingle,
    supportsStatus: true,
    commands: [...powerCommands, relaySwitchMode],
    // These are fixed zeros on the non-metered Switch 1, even when turned on.
    ignoredStatusKeys: ["voltage", "power", "usedElectricity", "electricCurrent"],
    statusFields: [{ key: "switchStatus", label: "Power", formatter: formatSwitchStatus }],
  },
  {
    key: "relaySwitchSinglePm",
    icon: "plug",
    matchers: officialDeviceTypes.relaySwitchSinglePm,
    supportsStatus: true,
    commands: [...powerCommands, relaySwitchMode],
    statusFields: [
      { key: "switchStatus", label: "Power", formatter: formatSwitchStatus },
      { key: "voltage", label: "Voltage", formatter: (v) => (typeof v === "number" ? `${v.toFixed(1)} V` : undefined) },
      wattageField,
      dailyEnergy,
      { key: "electricCurrent", label: "Current", formatter: (v) => (typeof v === "number" ? `${v} mA` : undefined) },
    ],
  },
  {
    key: "relaySwitchDual",
    icon: "plug",
    matchers: officialDeviceTypes.relaySwitchDual,
    supportsStatus: true,
    commands: [
      { id: "turnOn:1", label: "Turn On (ch1)", command: COMMAND_TURN_ON, fixedParameter: "1" },
      { id: "turnOn:2", label: "Turn On (ch2)", command: COMMAND_TURN_ON, fixedParameter: "2" },
      { id: "turnOff:1", label: "Turn Off (ch1)", command: COMMAND_TURN_OFF, fixedParameter: "1" },
      { id: "turnOff:2", label: "Turn Off (ch2)", command: COMMAND_TURN_OFF, fixedParameter: "2" },
      { id: "toggle:1", label: "Toggle (ch1)", command: COMMAND_TOGGLE, fixedParameter: "1" },
      { id: "toggle:2", label: "Toggle (ch2)", command: COMMAND_TOGGLE, fixedParameter: "2" },
      {
        label: "Wall switch mode",
        command: COMMAND_SET_MODE,
        parameter: {
          type: "text",
          defaultValue: "1;0",
          validate: value => /^[12];[0-3]$/.test(value),
          placeholder: "channel;mode (e.g. 1;0)",
          helperText: "Channel 1 or 2, then mode 0 toggle, 1 edge, 2 detached or 3 momentary. Example: 1;0.",
        },
      },
      {
        label: "Set Position",
        command: COMMAND_SET_POSITION,
        description: "Position 0 is fully open and 100 is fully closed.",
        parameter: { type: "range", min: 0, max: 100, defaultValue: 0, displayFormatter: (v) => `${Math.round(v)}%` },
      },
    ],
    statusFields: [
      { key: "switch1Status", label: "Channel 1", formatter: formatSwitchStatus },
      { key: "switch2Status", label: "Channel 2", formatter: formatSwitchStatus },
      { key: "switch1Voltage", label: "Channel 1 Voltage", formatter: (v) => (typeof v === "number" ? `${v.toFixed(1)} V` : undefined) },
      { key: "switch2Voltage", label: "Channel 2 Voltage", formatter: (v) => (typeof v === "number" ? `${v.toFixed(1)} V` : undefined) },
      { ...wattageField, key: "switch1Power", label: "Channel 1 Power" },
      { ...wattageField, key: "switch2Power", label: "Channel 2 Power" },
      { ...dailyEnergy, key: "switch1UsedElectricity", label: "Channel 1 energy used today" },
      { ...dailyEnergy, key: "switch2UsedElectricity", label: "Channel 2 energy used today" },
      { key: "switch1ElectricCurrent", label: "Channel 1 Current", formatter: (v) => (typeof v === "number" ? `${v} mA` : undefined) },
      { key: "switch2ElectricCurrent", label: "Channel 2 Current", formatter: (v) => (typeof v === "number" ? `${v} mA` : undefined) },
      onlineField,
      { key: "calibrate", label: "Calibrated" },
      { key: "position", label: "Position", formatter: positionAtEndpoints(true) },
      { key: "isStuck", label: "Stuck" },
    ],
  },
  {
    key: "garageDoor",
    icon: "garage",
    matchers: officialDeviceTypes.garageDoor,
    supportsStatus: true,
    commands: [
      { label: "Turn On", command: COMMAND_TURN_ON },
      { label: "Turn Off", command: COMMAND_TURN_OFF },
    ],
    statusFields: [
      { key: "doorStatus", label: "Door", formatter: v => v === 0 ? "On" : v === 1 ? "Off" : undefined },
      onlineField,
    ],
  },
  {
    key: "humidifier",
    icon: "humidifier",
    matchers: officialDeviceTypes.humidifier,
    supportsStatus: true,
    controlFamily: "humidifier",
    commands: [
      { label: "Turn On", command: COMMAND_TURN_ON },
      { label: "Turn Off", command: COMMAND_TURN_OFF },
      {
        label: "Set Mode",
        command: COMMAND_SET_MODE,
        parameter: {
          type: "range", min: 0, max: 100, unit: "%", defaultValue: 50,
          presets: [
            { label: "Auto", parameter: () => "auto" },
            { label: "Low", parameter: () => "101" },
            { label: "Medium", parameter: () => "102" },
            { label: "High", parameter: () => "103" },
          ],
        },
      },
    ],
    statusFields: [
      { key: "auto", label: "Auto", detailOnly: true },
      { key: "childLock", label: "Child Lock", formatter: formatSwitchStatus },
      { key: "sound", label: "Mute", detailOnly: true, formatter: formatSwitchStatus },
      { key: "power", label: "Power" },
      humidityField,
      temperatureField,
      { key: "nebulizationEfficiency", label: "Output", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
      { key: "lackWater", label: "Water Tank", formatter: (v) => (v === undefined || v === null ? undefined : v ? "Empty" : "Water Present") },
    ],
  },
  {
    key: "evaporativeHumidifier",
    icon: "humidifier",
    matchers: [
      ...officialDeviceTypes.evaporativeHumidifier,
      "Evaporative Humidifier", "Evaporative Humidifier (Auto-refill)",
    ],
    supportsStatus: true,
    controlFamily: "evaporativeHumidifier",
    commands: [
      { label: "Turn On", command: COMMAND_TURN_ON },
      { label: "Turn Off", command: COMMAND_TURN_OFF },
      {
        label: "Set Mode",
        command: COMMAND_SET_MODE,
        parameter: {
          type: "range", min: 0, max: 100, unit: "%", defaultValue: 60,
          parseAsJson: true,
          validateJson: validEvaporativeHumidifierMode,
          presets: evaporativeModes.map(({ label, mode }) => ({
            label,
            parameter: (targetHumidify: number) => ({ mode, targetHumidify }),
          })),
        },
      },
      {
        label: "Child Lock",
        command: "setChildLock",
        parameter: {
          type: "enum",
          options: [
            { label: "Child Lock On", value: true },
            { label: "Child Lock Off", value: false },
          ],
          defaultValue: true,
        },
      },
    ],
    statusFields: [
      {
        key: "filterElement", label: "Filter", detailOnly: true,
        subFields: [
          { key: "usedHours", label: "Filter hours used", formatter: hours },
          { key: "effectiveUsageHours", label: "Filter service life", formatter: hours },
        ],
      },
      { key: "power", label: "Power" },
      humidityField,
      {
        key: "mode", label: "Mode",
        formatter: value => {
          if (value == null) return undefined;
          const mode = numericReading(value);
          return evaporativeModes.find(item => item.mode === mode)?.label ?? String(value);
        },
      },
      {
        key: "drying", label: "Filter drying",
        formatter: value => {
          if (value == null) return undefined;
          if (typeof value === "boolean") return value ? "Running" : "Stopped";
          return String(value);
        },
      },
      { key: "childLock", label: "Child Lock", formatter: formatSwitchStatus },
    ],
  },
  {
    key: "airPurifier",
    icon: "purifier",
    matchers: officialDeviceTypes.airPurifier,
    supportsStatus: true,
    commands: [
      { label: "Turn On", command: COMMAND_TURN_ON },
      { label: "Turn Off", command: COMMAND_TURN_OFF },
      {
        label: "Set Mode",
        command: COMMAND_SET_MODE,
        parameter: {
          type: "text",
          defaultValue: '{"mode":1,"fanGear":1}',
          parseAsJson: true,
          validateJson: value => isObject(value) && positiveInteger(value.mode, 4)
            && (value.mode === 1 ? positiveInteger(value.fanGear, 3) : value.fanGear === undefined),
          helperText: "Air purifier mode instructions",
        },
      },
      {
        label: "Child Lock",
        command: "setChildLock",
        parameter: {
          type: "enum",
          options: [
            { label: "Enable", value: 1 },
            { label: "Disable", value: 0 },
          ],
          defaultValue: 1,
        },
      },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      { key: "mode", label: "Mode", formatter: statusLabels({ "1": "Manual airflow", "2": "Auto", "3": "Silent", "4": "Pet" }) },
      { key: "childLock", label: "Child Lock", formatter: formatSwitchStatus },
    ],
  },
  {
    key: "smartRadiator",
    icon: "thermostat",
    matchers: [...officialDeviceTypes.smartRadiator, "Smart Radiato Thermostat"],
    supportsStatus: true,
    commands: [
      { label: "Turn On", command: COMMAND_TURN_ON },
      { label: "Turn Off", command: COMMAND_TURN_OFF },
      {
        label: "Set Mode",
        command: COMMAND_SET_MODE,
        parameter: {
          type: "enum",
          defaultValue: 1,
          options: [
            { label: "Radiator Schedule", value: 0 },
            { label: "Radiator Manual", value: 1 },
            { label: "Radiator Off", value: 2 },
            { label: "Radiator Energy Saving", value: 3 },
            { label: "Radiator Comfort", value: 4 },
            { label: "Radiator Rapid Heating", value: 5 },
          ],
        },
      },
      {
        label: "Set Manual Temperature",
        command: "setManualModeTemperature",
        parameter: { type: "range", min: 4, max: 35, unit: "°C", defaultValue: 21, displayFormatter: (v) => `${v}°C` },
      },
    ],
    statusFields: [
      { key: "temperature", label: "Temp", formatter: (v) => (v === undefined || v === null ? undefined : `${v}°C`) },
      { key: "mode", label: "Mode", formatter: statusLabels({ "0": "Radiator Schedule", "1": "Radiator Manual", "2": "Radiator Off", "3": "Radiator Energy Saving", "4": "Radiator Comfort", "5": "Radiator Rapid Heating" }) },
      batteryField,
    ],
  },
  {
    key: "smartFan",
    legacyOnly: true,
    icon: "fan",
    matchers: ["Smart Fan"],
    supportsStatus: true,
    // The original Smart Fan uses one comma-separated command, unlike circulator fans.
    commands: [
      ...onOffCommands,
      {
        label: "Set fan status",
        command: "setAllStatus",
        parameter: {
          type: "text", required: true, placeholder: "on,1,1,60",
          helperText: "Power (on/off), mode (1 standard, 2 natural), fan speed (1-4), swing (0-120 degrees)",
          validate: value => /^(on|off),[12],[1-4],(\d{1,2}|1[01]\d|120)$/.test(value),
        },
      },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      { key: "mode", label: "Mode", formatter: statusLabels({ "1": "Standard", "2": "Natural" }) },
      { key: "speed", label: "Speed" },
      { key: "shaking", label: "Osc", formatter: formatSwitchStatus },
      { key: "shakeCenter", label: "Swing center", detailOnly: true },
      { key: "shakeRange", label: "Swing range", detailOnly: true },
    ],
  },
  {
    key: "fan",
    icon: "fan",
    matchers: [...officialDeviceTypes.fan, "Fan", "Standing Circulator Fan", "WoFan2"],
    supportsStatus: true,
    controlFamily: "fan",
    commands: [
      { label: "Horizontal Oscillation On", command: "setOscillation", id: "oscillation:on", fixedParameter: "on", supplemental: true },
      { label: "Horizontal Oscillation Off", command: "setOscillation", id: "oscillation:off", fixedParameter: "off", supplemental: true },
      { label: "Vertical Oscillation On", command: "setVerticalOscillation", id: "vertical:on", fixedParameter: "on", supplemental: true },
      { label: "Vertical Oscillation Off", command: "setVerticalOscillation", id: "vertical:off", fixedParameter: "off", supplemental: true },
      { label: "Off timer", command: "closeDelay", supplemental: true,
        parameter: { type: "range", min: 1, max: 36000, step: 1, defaultValue: 3600 } },
      { label: "Turn On", command: COMMAND_TURN_ON },
      { label: "Turn Off", command: COMMAND_TURN_OFF },
      {
        label: "Nightlight",
        command: "setNightLightMode",
        parameter: {
          type: "enum",
          options: [
            { label: "Nightlight Off", value: "off" },
            { label: "Nightlight Bright", value: "1" },
            { label: "Nightlight Dim", value: "2" },
          ],
          defaultValue: "off",
        },
      },
      windMode(standardFanModes),
      {
        label: "Wind Speed",
        command: "setWindSpeed",
        parameter: { type: "range", min: 1, max: 100, defaultValue: 50, displayFormatter: (v) => `${Math.round(v)}` },
      },
    ],
    statusFields: [
      { key: "nightStatus", label: "Nightlight", formatter: statusLabels({ 1: "Bright level", 2: "Dim level", off: "Off" }) },
      { key: "verticalOscillation", label: "Vertical Oscillation", detailOnly: true },
      { ...chargingField, detailOnly: true },
      { key: "power", label: "Power" },
      { key: "mode", label: "Mode", formatter: statusLabels(standardFanModes) },
      { key: "fanSpeed", label: "Wind Speed" },
      batteryField,
      { key: "oscillation", label: "Osc" },
    ],
  },
  {
    key: "vacuumBasic",
    icon: "vacuum",
    matchers: [...officialDeviceTypes.vacuumBasic, "Mini Robot Vacuum K10+", "Mini Robot Vacuum K10+ Pro"],
    supportsStatus: true,
    controlFamily: "vacuumBasic",
    commands: [
      { label: "Start", command: "start" },
      { label: "Stop", command: "stop" },
      { label: "Dock", command: "dock" },
      {
        label: "Suction (PowLevel)",
        command: "PowLevel",
        parameter: { type: "range", min: 0, max: 3, defaultValue: 1, displayFormatter: (v) => `${Math.round(v)}` },
      },
    ],
    statusFields: [
      vacuumWorkingField,
      connectionField,
      batteryField,
    ],
  },
  {
    key: "vacuumAdvancedK20",
    icon: "vacuum",
    matchers: [
      ...officialDeviceTypes.vacuumAdvancedK20,
      "Multitasking Household Robot", "Multitasking Household Robot K20+ Pro",
      "Robot Vacuum Cleaner K20+ Pro",
    ],
    supportsStatus: true,
    commands: [
      vacuumStart("mop"),
      { label: "Pause", command: "pause" },
      { label: "Dock", command: "dock" },
      { label: "Set Volume", command: "setVolume", parameter: { type: "range", min: 0, max: 100, defaultValue: 50 } },
      vacuumChange(),
    ],
    statusFields: [
      vacuumWorkingField,
      vacuumTaskField,
      connectionField,
      batteryField,
    ],
  },
  {
    key: "vacuumAdvancedK10Combo",
    icon: "vacuum",
    matchers: [...officialDeviceTypes.vacuumAdvancedK10Combo, "K10+ Pro Combo"],
    supportsStatus: true,
    commands: [
      vacuumStart("mop"),
      { label: "Pause", command: "pause" },
      { label: "Dock", command: "dock" },
      { label: "Set Volume", command: "setVolume", parameter: { type: "range", min: 0, max: 100, defaultValue: 50 } },
      vacuumChange({ water: false }),
    ],
    statusFields: [
      vacuumWorkingField,
      vacuumTaskField,
      connectionField,
      batteryField,
    ],
  },
  {
    key: "vacuumS10S20",
    icon: "vacuum",
    matchers: [...officialDeviceTypes.vacuumS10S20, "Floor Cleaning Robot S10", "Floor Cleaning Robot S20", "S20"],
    supportsStatus: true,
    commands: [
      // The v1.3.2 S10/S20 input hint omitted times. Preserve these drafts verbatim.
      vacuumStart("sweep_mop", { optionalTimes: true }),
      { label: "Add Water to Humidifier", command: "addWaterForHumi", description: "S10 refill caution" },
      { label: "Pause", command: "pause" },
      { label: "Dock", command: "dock" },
      { label: "Set Volume", command: "setVolume", parameter: { type: "range", min: 0, max: 100, defaultValue: 50 } },
      {
        label: "Self Clean",
        command: "selfClean",
        parameter: {
          type: "enum",
          options: [
            { label: "Wash Mop", value: 1 },
            { label: "Dry Mop", value: 2 },
            { label: "Terminate", value: 3 },
          ],
          defaultValue: 1,
        },
      },
      vacuumChange(),
    ],
    statusFields: [
      { key: "waterBaseBattery", label: "Water Base Battery", formatter: v => typeof v === "number" ? `${v}%` : undefined },
      vacuumTaskField,
      vacuumWorkingField,
      connectionField,
      batteryField,
    ],
  },
  {
    key: "vacuumK11",
    icon: "vacuum",
    matchers: [
      ...officialDeviceTypes.vacuumK11,
      "K11+", "K11+ Pro", "Robot Vacuum K11+", "Robot Vacuum K11+ Pro",
      "Robot Vacuum Cleaner K11 Plus", "Robot Vacuum Cleaner K11+ Pro",
    ],
    supportsStatus: true,
    commands: [
      vacuumStart("mop"),
      { label: "Pause", command: "pause" },
      { label: "Dock", command: "dock" },
      { label: "Set Volume", command: "setVolume", parameter: { type: "range", min: 0, max: 100, defaultValue: 50 } },
      vacuumChange({ partial: true }),
    ],
    statusFields: [
      { key: "enableCloudService", label: "Cloud service", detailOnly: true },
      vacuumWorkingField,
      connectionField,
      batteryField,
      vacuumTaskField,
    ],
  },
  {
    key: "ceilingLight",
    icon: "light",
    matchers: [...officialDeviceTypes.ceilingLight, "WoCeiling", "WoCeilingPro"],
    supportsStatus: true,
    controlFamily: "ceilingLight",
    commands: [
      ...powerCommands,
      { label: "Brightness", command: COMMAND_SET_BRIGHTNESS, parameter: { type: "range", unit: "%", min: 1, max: 100, defaultValue: 80 } },
      {
        label: "Color Temperature",
        command: COMMAND_SET_COLOR_TEMPERATURE,
        parameter: { type: "range", unit: "K", min: 2700, max: 6500, step: 100, defaultValue: 4000, displayFormatter: (v) => `${Math.round(v)}K` },
      },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      { key: "brightness", label: "Brightness", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
      { key: "colorTemperature", label: "ColorTemp", formatter: (v) => (v === undefined ? "—" : `${v}K`) },
      connectionField,
    ],
  },
  {
    key: "floorLamp",
    icon: "light",
    matchers: officialDeviceTypes.floorLamp,
    supportsStatus: true,
    controlFamily: "lighting",
    commands: [
      ...powerCommands,
      {
        label: "Brightness",
        command: COMMAND_SET_BRIGHTNESS,
        parameter: { type: "range", unit: "%", min: 0, max: 100, defaultValue: 80, displayFormatter: (v) => `${Math.round(v)}%` },
      },
      {
        label: "Color Temperature",
        command: COMMAND_SET_COLOR_TEMPERATURE,
        parameter: {
          type: "range", unit: "K",
          min: 2700,
          max: 6500,
          step: 100,
          defaultValue: 4000,
          displayFormatter: (v) => `${Math.round(v)}K`,
        },
      },
      {
        label: "Color",
        command: COMMAND_SET_COLOR,
        parameter: {
          type: "text",
          defaultValue: "255:255:255",
          placeholder: "R:G:B (0-255)",
        },
      },
    ],
    statusFields: [
      onlineField,
      { key: "power", label: "Power" },
      { key: "brightness", label: "Brightness", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
      { key: "color", label: "Color" },
      { key: "colorTemperature", label: "ColorTemp", formatter: (v) => (v === undefined ? "—" : `${v}K`) },
    ],
  },
  {
    key: "rgbicwwFloorLamp",
    icon: "light",
    matchers: [...officialDeviceTypes.rgbicwwFloorLamp, "RGBICWW Floor Light"],
    supportsStatus: true,
    controlFamily: "lighting",
    commands: [
      ...powerCommands,
      { label: "Brightness", command: COMMAND_SET_BRIGHTNESS, parameter: { type: "range", unit: "%", min: 0, max: 100, defaultValue: 80 } },
      { label: "Color Temperature", command: COMMAND_SET_COLOR_TEMPERATURE, parameter: { type: "range", unit: "K", min: 2700, max: 6500, step: 100, defaultValue: 4000 } },
      { label: "Color", command: COMMAND_SET_COLOR, parameter: { ...rgbParameter, defaultValue: "255:255:255" } },
      { label: "Light Effect", command: "setLightEffect", supplemental: true, parameter: lightEffectParameter(0) },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      { key: "brightness", label: "Brightness", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
      { key: "color", label: "Color" },
      { key: "colorTemperature", label: "ColorTemp", formatter: (v) => (v === undefined ? "—" : `${v}K`) },
      connectionField,
    ],
  },
  {
    key: "stripLight",
    icon: "light",
    matchers: [...officialDeviceTypes.stripLight, "LED Strip Light"],
    supportsStatus: true,
    controlFamily: "lighting",
    commands: [
      ...powerCommands,
      {
        label: "Brightness",
        command: COMMAND_SET_BRIGHTNESS,
        parameter: { type: "range", unit: "%", min: 1, max: 100, defaultValue: 80, displayFormatter: (v) => `${Math.round(v)}%` },
      },
      {
        label: "Color",
        command: COMMAND_SET_COLOR,
        parameter: {
          type: "text",
          defaultValue: "255:255:255",
          placeholder: "R:G:B",
        },
      },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      { key: "brightness", label: "Brightness", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
      { key: "color", label: "Color" },
      connectionField,
    ],
  },
  {
    key: "colorBulb",
    icon: "light",
    matchers: [...officialDeviceTypes.colorBulb, "Bulb", "WoBulb"],
    supportsStatus: true,
    controlFamily: "lighting",
    commands: [
      ...powerCommands,
      { label: "Brightness", command: COMMAND_SET_BRIGHTNESS, parameter: { type: "range", unit: "%", min: 1, max: 100, defaultValue: 80 } },
      {
        label: "Color",
        command: COMMAND_SET_COLOR,
        parameter: { type: "text", defaultValue: "255:255:255", placeholder: "R:G:B" },
      },
      {
        label: "Color Temperature",
        command: COMMAND_SET_COLOR_TEMPERATURE,
        parameter: { type: "range", unit: "K", min: 2700, max: 6500, step: 100, defaultValue: 4000 },
      },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      { key: "brightness", label: "Brightness", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
      { key: "color", label: "Color" },
      { key: "colorTemperature", label: "ColorTemp", formatter: (v) => (v === undefined ? "—" : `${v}K`) },
    ],
  },
  {
    key: "waterLeak",
    icon: "leak",
    matchers: [...officialDeviceTypes.waterLeak, "Water Leak Detector"],
    supportsStatus: true,
    statusFields: [
      {
        key: "status",
        label: "Leak",
        formatter: (value) => {
          const code = typeof value === "string" ? value.trim() : value;
          if (code == null || code === "") return "—";
          if (code === 1 || code === "1") return "Detected";
          if (code === 0 || code === "0") return "None";
          return String(value);
        },
      },
      batteryField,
    ],
  },
  {
    key: "meter",
    icon: "sensors",
    matchers: [
      ...officialDeviceTypes.meter,
      "Meter Plus", "Meter Plus (JP)", "Meter Plus (US)", "Meter Pro", "Outdoor Meter", "WoMeter",
      "WoMeterPlus",
    ],
    supportsStatus: true,
    supportsEnvironmentStatus: true,
    statusFields: [
      bandedBattery([10, 20, 60, 100], ["MeterPro", "Meter Pro"]),
      ...tempHumidityFields,
    ],
  },
  {
    key: "meterCo2",
    icon: "sensors",
    matchers: [
      ...officialDeviceTypes.meterCo2,
      "Meter Pro CO2", "Meter Pro (CO2)", "Meter Pro(CO2)", "Meter Pro CO2 Monitor",
    ],
    supportsStatus: true,
    supportsEnvironmentStatus: true,
    statusFields: [
      batteryField,
      ...tempHumidityFields,
      { key: "CO2", label: "CO2", formatter: value => {
        const ppm = numericReading(value);
        return ppm == null || ppm < 0 ? undefined : `${ppm} ppm`;
      } },
    ],
  },
  {
    key: "hub2",
    icon: "hub",
    matchers: [...officialDeviceTypes.hub2, "WoHub2"],
    supportsStatus: true,
    supportsEnvironmentStatus: true,
    statusFields: [
      ...tempHumidityFields,
      lightLevel(20),
    ],
  },
  {
    key: "hub3",
    icon: "hub",
    matchers: [...officialDeviceTypes.hub3, "WoHub3"],
    supportsStatus: true,
    supportsEnvironmentStatus: true,
    statusFields: [
      ...tempHumidityFields,
      lightLevel(10),
      motionField,
      connectionField,
    ],
  },
  {
    key: "videoDoorbell",
    icon: "doorbell",
    matchers: officialDeviceTypes.videoDoorbell,
    supportsStatus: true,
    commands: [
      { label: "Enable Motion Detection", command: "enableMotionDetection" },
      { label: "Disable Motion Detection", command: "disableMotionDetection" },
    ],
    statusFields: [
      onlineField,
      batteryField,
    ],
  },
  {
    key: "keypad",
    icon: "keypad",
    matchers: [...officialDeviceTypes.keypad, "WoKeypad"],
    supportsStatus: true,
    commands: keyManagementCommands,
  },
  {
    key: "keypadWithBattery",
    icon: "keypad",
    matchers: [...officialDeviceTypes.keypadWithBattery, "WoKeypadTouch"],
    supportsStatus: true,
    commands: keyManagementCommands,
    statusFields: [
      batteryField,
    ],
  },
  {
    key: "stripLight3",
    icon: "light",
    matchers: [...officialDeviceTypes.stripLight3, "LED Strip Light 3"],
    supportsStatus: true,
    controlFamily: "lighting",
    commands: [
      ...powerCommands,
      {
        label: "Brightness",
        command: COMMAND_SET_BRIGHTNESS,
        parameter: { type: "range", unit: "%", min: 0, max: 100, defaultValue: 80, displayFormatter: (v) => `${Math.round(v)}%` },
      },
      {
        label: "Color",
        command: COMMAND_SET_COLOR,
        parameter: { type: "text", defaultValue: "255:255:255", placeholder: "R:G:B" },
      },
      {
        label: "Color Temperature",
        command: COMMAND_SET_COLOR_TEMPERATURE,
        parameter: { type: "range", unit: "K", min: 2700, max: 6500, defaultValue: 4000, step: 100 },
      },
    ],
    statusFields: [
      connectionField,
      { key: "color", label: "Color" },
      { key: "power", label: "Power" },
      { key: "brightness", label: "Brightness", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
      { key: "colorTemperature", label: "ColorTemp", formatter: (v) => (v === undefined ? "—" : `${v}K`) },
    ],
  },
  {
    key: "vacuumS30",
    icon: "vacuum",
    matchers: [...officialDeviceTypes.vacuumS30, "Floor Cleaning Robot S30"],
    supportsStatus: true,
    commands: [
      vacuumStart("sweep_mop", { maxCycles: Number.MAX_SAFE_INTEGER }),
      { label: "Pause", command: "pause" },
      { label: "Dock", command: "dock" },
      { label: "Set Volume", command: "setVolume", parameter: { type: "range", min: 0, max: 100, defaultValue: 50 } },
      {
        label: "Self Clean",
        command: "selfClean",
        parameter: {
          type: "enum",
          options: [
            { label: "Wash Mop", value: 1 },
            { label: "Start Mop Drying", value: 2 },
            { label: "Stop Mop Drying", value: 3 },
            { label: "Collect Dust", value: 4 },
          ],
          defaultValue: 1,
        },
      },
      vacuumChange({ maxCycles: Number.MAX_SAFE_INTEGER }),
    ],
    statusFields: [
      vacuumWorkingField,
      connectionField,
      batteryField,
      { key: "waterBaseBattery", label: "Water Base Battery", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
      vacuumTaskField,
    ],
  },
  {
    key: "fan2Pro",
    icon: "fan",
    matchers: officialDeviceTypes.fan2Pro,
    supportsStatus: true,
    commands: [
      { label: "Turn On", command: COMMAND_TURN_ON },
      { label: "Turn Off", command: COMMAND_TURN_OFF },
      { label: "Nightlight", command: "setNightLightMode", parameter: { type: "enum", options: [{ label: "Nightlight Off", value: "off" }, { label: "Nightlight Bright", value: "0" }, { label: "Nightlight Dim", value: "1" }], defaultValue: "off" } },
      windMode(proFanModes),
      { label: "Wind Speed", command: "setWindSpeed", parameter: { type: "range", min: 1, max: 100, defaultValue: 50 } },
      { id: "setOscillation:on", label: "Horizontal Oscillation On", command: "setOscillation", fixedParameter: "on" },
      { id: "setOscillation:off", label: "Horizontal Oscillation Off", command: "setOscillation", fixedParameter: "off" },
      { id: "setVerticalOscillation:on", label: "Vertical Oscillation On", command: "setVerticalOscillation", fixedParameter: "on" },
      { id: "setVerticalOscillation:off", label: "Vertical Oscillation Off", command: "setVerticalOscillation", fixedParameter: "off" },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      { key: "mode", label: "Mode", formatter: statusLabels({ ...proFanModes, custom: "Custom Mode" }) },
      connectionField,
      { key: "nightStatus", label: "Nightlight", formatter: statusLabels({ 0: "Bright level", 1: "Dim level", off: "Off", on: "On" }) },
      { key: "oscillation", label: "Oscillation" },
      { key: "verticalOscillation", label: "Vertical Oscillation" },
      chargingField,
      { key: "fanSpeed", label: "Wind Speed" },
    ],
  },
  {
    key: "rgbNeonRope",
    icon: "light",
    controlFamily: "rgbLighting",
    matchers: [officialDeviceTypes.rgbNeonRope[0], "RGBIC Rope"],
    supportsStatus: true,
    commands: [
      ...powerCommands,
      { label: "Brightness", command: COMMAND_SET_BRIGHTNESS, parameter: { type: "range", unit: "%", min: 0, max: 100, defaultValue: 80 } },
      { label: "Color", command: COMMAND_SET_COLOR, parameter: rgbParameter },
      { label: "Light Effect", command: "setLightEffect", parameter: lightEffectParameter() },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      connectionField,
      { key: "brightness", label: "Brightness", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
      { key: "color", label: "Color" },
    ],
  },
  {
    key: "rgbNeonWireRope",
    icon: "light",
    controlFamily: "rgbLighting",
    matchers: [officialDeviceTypes.rgbNeonRope[1], "RGBIC Wire Neon Rope Light"],
    supportsStatus: true,
    commands: [
      ...powerCommands,
      { label: "Brightness", command: COMMAND_SET_BRIGHTNESS, parameter: { type: "range", unit: "%", min: 0, max: 100, defaultValue: 80 } },
      { label: "Color", command: COMMAND_SET_COLOR, parameter: rgbParameter },
      { label: "Light Effect", command: "setLightEffect", parameter: lightEffectParameter() },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      connectionField,
      { key: "brightness", label: "Brightness", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
      { key: "color", label: "Color" },
      { key: "colorTemperature", label: "Color Temperature", formatter: (v) => (v === undefined || v === null ? undefined : `${v}K`) },
    ],
  },
  {
    key: "rgbicwwStripLight",
    icon: "light",
    controlFamily: "rgbLighting",
    matchers: [...officialDeviceTypes.rgbicwwStripLight, "RGBICWW Strip"],
    supportsStatus: true,
    commands: [
      ...powerCommands,
      { label: "Brightness", command: COMMAND_SET_BRIGHTNESS, parameter: { type: "range", unit: "%", min: 0, max: 100, defaultValue: 80 } },
      { label: "Color Temperature", command: COMMAND_SET_COLOR_TEMPERATURE, parameter: { type: "range", unit: "K", min: 2700, max: 6500, step: 100, defaultValue: 4000 } },
      { label: "Color", command: COMMAND_SET_COLOR, parameter: rgbParameter },
      { label: "Light Effect", command: "setLightEffect", parameter: lightEffectParameter() },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      connectionField,
      { key: "brightness", label: "Brightness", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
      { key: "color", label: "Color" },
      { key: "colorTemperature", label: "Color Temperature", formatter: (v) => (v === undefined || v === null ? undefined : `${v}K`) },
    ],
  },
  {
    key: "rgbicwwLightBars",
    icon: "light",
    controlFamily: "rgbLighting",
    matchers: officialDeviceTypes.rgbicwwLightBars,
    supportsStatus: true,
    commands: [
      ...powerCommands,
      { label: "Brightness", command: COMMAND_SET_BRIGHTNESS, parameter: { type: "range", unit: "%", min: 0, max: 100, defaultValue: 80 } },
      { label: "Color Temperature", command: COMMAND_SET_COLOR_TEMPERATURE, parameter: { type: "range", unit: "K", min: 2700, max: 6500, step: 100, defaultValue: 4000 } },
      { label: "Color", command: COMMAND_SET_COLOR, parameter: rgbParameter },
      { label: "Brightness and Temperature", command: "setBrightnessAndTemperature", parameter: { type: "text", required: true, parseAsJson: true, placeholder: '{"brightness":80,"temperature":4000}' } },
      { label: "Music Color Mode", command: "setMusicColorMode", parameter: { type: "text", required: true, parseAsJson: true, placeholder: '{"colorList":["255:255:255"]}' } },
      { label: "Music Parameter Mode", command: "setMusicParamMode", parameter: { type: "text", required: true, parseAsJson: true, placeholder: '{"musicMode":0,"musicLevel":50,"sensitivity":50,"controllerMode":0}' } },
      { label: "Effect Color Mode", command: "setEffectColorMode", parameter: { type: "text", required: true, parseAsJson: true, placeholder: '{"style":0,"colorList":["255:255:255"]}' } },
      { label: "Effect Speed Mode", command: "setEffectSpeedMode", parameter: { type: "text", required: true, parseAsJson: true, placeholder: '{"speed":100}' } },
      { label: "Segment Color Mode", command: "setSegmentColorMode", parameter: { type: "text", required: true, parseAsJson: true, placeholder: '{"color":"255:255:255","lightIndex":0}' } },
      { label: "Light Effect", command: "setLightEffect", parameter: lightEffectParameter() },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      connectionField,
      { key: "brightness", label: "Brightness", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
      { key: "color", label: "Color" },
      { key: "colorTemperature", label: "Color Temperature", formatter: (v) => (v === undefined || v === null ? undefined : `${v}K`) },
    ],
  },
  {
    key: "permanentOutdoorLights",
    icon: "light",
    controlFamily: "rgbLighting",
    matchers: officialDeviceTypes.permanentOutdoorLights,
    supportsStatus: true,
    commands: [
      ...powerCommands,
      { label: "Brightness", command: COMMAND_SET_BRIGHTNESS, parameter: { type: "range", unit: "%", min: 0, max: 100, defaultValue: 80 } },
      { label: "Color Temperature", command: COMMAND_SET_COLOR_TEMPERATURE, parameter: { type: "range", unit: "K", min: 2700, max: 6500, step: 100, defaultValue: 4000 } },
      { label: "Color", command: COMMAND_SET_COLOR, parameter: rgbParameter },
      { label: "Light Effect", command: "setLightEffect", parameter: lightEffectParameter() },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      connectionField,
      { key: "brightness", label: "Brightness", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
      { key: "color", label: "Color" },
      { key: "colorTemperature", label: "Color Temperature", formatter: (v) => (v === undefined || v === null ? undefined : `${v}K`) },
    ],
  },
  {
    key: "rgbicwwCeilingLight",
    icon: "light",
    controlFamily: "rgbLighting",
    matchers: officialDeviceTypes.rgbicwwCeilingLight,
    supportsStatus: true,
    commands: [
      ...powerCommands,
      { label: "Turn On Main Light", command: "turnOnMainLight" },
      { label: "Turn Off Main Light", command: "turnOffMainLight" },
      { label: "Turn On Color Light", command: "turnOnColorLight" },
      { label: "Turn Off Color Light", command: "turnOffColorLight" },
      { label: "Main Light Brightness", command: "setMainLightBrightness", parameter: { type: "range", unit: "%", min: 1, max: 100, defaultValue: 80 } },
      { label: "Main Light Color Temperature", command: "setMainLightColorTemp", parameter: { type: "range", unit: "K", min: 2700, max: 6500, step: 100, defaultValue: 4000 } },
      { label: "Color Light Brightness", command: "setColorLightBrightness", parameter: { type: "range", unit: "%", min: 1, max: 100, defaultValue: 80 } },
      { label: "Color Light RGB", command: "setColorLightRGB", parameter: rgbParameter },
      { label: "Light Effect", command: "setLightEffect", parameter: lightEffectParameter() },
    ],
    statusFields: [
      { key: "power", label: "Power", formatter: value => value === "partial" ? "Partially on" : formatSwitchStatus(value) },
      connectionField,
      { key: "mainLightPower", label: "Main Light" },
      { key: "mainLightBrightness", label: "Main Light Brightness", formatter: withLightUnit("%") },
      { key: "mainLightColorTemp", label: "Main Light Color Temperature", formatter: withLightUnit("K") },
      { key: "colorLightPower", label: "Color Light" },
      { key: "colorLightBrightness", label: "Color Light Brightness", formatter: withLightUnit("%") },
      { key: "colorLightRGB", label: "Color Light RGB" },
    ],
  },
  {
    key: "candleWarmer",
    icon: "light",
    matchers: officialDeviceTypes.candleWarmer,
    supportsStatus: true,
    commands: [
      ...powerCommands,
      { label: "Brightness", command: COMMAND_SET_BRIGHTNESS, parameter: { type: "range", unit: "%", min: 0, max: 100, defaultValue: 80 } },
    ],
    statusFields: [
      connectionField,
      { key: "brightness", label: "Brightness", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
      { key: "power", label: "Power" },
    ],
  },
  {
    key: "motionSensor",
    icon: "motion",
    matchers: officialDeviceTypes.motionSensor,
    supportsStatus: true,
    statusFields: [
      motionField,
      { key: "brightness", label: "Brightness" },
      sensorBattery,
    ],
  },
  {
    key: "contactSensor",
    icon: "contact",
    matchers: officialDeviceTypes.contactSensor,
    supportsStatus: true,
    statusFields: [
      { key: "openState", label: "Contact", formatter: statusLabels({ close: "closed", timeOutNotClose: "Left open" }) },
      motionField,
      { key: "brightness", label: "Brightness" },
      sensorBattery,
    ],
  },
  {
    key: "presenceSensor",
    icon: "motion",
    matchers: officialDeviceTypes.presenceSensor,
    supportsStatus: true,
    statusFields: [
      { ...motionField, key: "detected", label: "Presence" },
      lightLevel(20),
      sensorBattery,
    ],
  },
  {
    key: "remoteButton",
    icon: "remote",
    matchers: officialDeviceTypes.remoteButton,
    supportsStatus: false,
    hide: true,
  },
  {
    key: "universalRemote",
    icon: "remote",
    matchers: [...officialDeviceTypes.universalRemote, "Universal Remote"],
    supportsStatus: true,
    statusFields: [
      batteryField,
      chargingField,
    ],
  },
  {
    key: "camera",
    icon: "camera",
    matchers: officialDeviceTypes.camera,
    supportsStatus: true,
    statusFields: cameraImageFields,
  },
  {
    key: "outdoorCamera3K",
    icon: "camera",
    matchers: officialDeviceTypes.outdoorCamera3K,
    supportsStatus: true,
    statusFields: cameraImageFields,
  },
  {
    key: "solarCamera2K",
    icon: "camera",
    matchers: officialDeviceTypes.solarCamera2K,
    supportsStatus: true,
    commands: [
      { label: "Enable Motion Detection", command: "enableMotionDetection" },
      { label: "Disable Motion Detection", command: "disableMotionDetection" },
    ],
    statusFields: [
      batteryField,
      onlineField,
      ...cameraImageFields,
    ],
  },
  {
    key: "cameraNoStatus",
    icon: "camera",
    matchers: [...officialDeviceTypes.cameraNoStatus, "Pan Tilt Cam"],
    supportsStatus: false,
    hide: true,
  },
  {
    key: "visionDoorbell",
    icon: "doorbell",
    matchers: officialDeviceTypes.visionDoorbell,
    supportsStatus: true,
    statusFields: [
      batteryField,
      onlineField,
    ],
  },
  {
    key: "videoDoorbellAddonMonitor",
    icon: "doorbell",
    matchers: officialDeviceTypes.videoDoorbellAddonMonitor,
    supportsStatus: false,
    hide: true,
  },
  {
    key: "legacyHub",
    icon: "hub",
    matchers: officialDeviceTypes.legacyHub,
    supportsStatus: false,
    hide: true,
  },
  {
    key: "aiHub",
    icon: "hub",
    matchers: officialDeviceTypes.aiHub,
    supportsStatus: true,
    statusFields: [connectionField],
  },
  {
    key: "hub4",
    icon: "hub",
    matchers: officialDeviceTypes.hub4,
    supportsStatus: true,
    supportsEnvironmentStatus: true,
    statusFields: [
      ...tempHumidityFields,
      lightLevel(10),
      motionField,
      connectionField,
    ],
  },
  {
    key: "homeClimatePanel",
    icon: "sensors",
    matchers: officialDeviceTypes.homeClimatePanel,
    supportsStatus: true,
    supportsEnvironmentStatus: true,
    statusFields: [
      batteryField,
      ...tempHumidityFields,
      motionField,
      { key: "brightness", label: "Brightness" },
    ],
  },
  {
    key: "weatherStation",
    icon: "sensors",
    matchers: officialDeviceTypes.weatherStation,
    supportsStatus: true,
    supportsEnvironmentStatus: true,
    commands: [
      { label: "Set today's quote", command: "customQuote", sensitive: true, parameter: { type: "text", required: true, multiline: true } },
      { label: "Reset today's quote", command: "cancelCustom" },
      {
        id: "setCustomPage", label: "Set custom page", command: "customPage", sensitive: true,
        parameter: {
          type: "text", defaultValue: "", required: true, multiline: true,
          helperText: "Custom page text supports up to 300 bytes and does not support line breaks. Use the clear button to remove it.",
          validate: value => !/[\r\n\u0085\u2028\u2029]/.test(value) && new Blob([value]).size <= 300,
        },
      },
      { id: "clearCustomPage", label: "Clear custom page", command: "customPage", fixedParameter: "", requiresConfirmation: true, sensitive: true },
    ],
    statusFields: [
      batteryField,
      ...tempHumidityFields,
    ],
  },
  {
    key: "aiArtFrame",
    icon: "frame",
    matchers: officialDeviceTypes.aiArtFrame,
    supportsStatus: true,
    commands: artFrameCommands,
    statusFields: artFrameFields,
  },
  {
    key: "aiArtFrame2",
    icon: "frame",
    matchers: officialDeviceTypes.aiArtFrame2,
    supportsStatus: true,
    commands: artFrameCommands,
    statusFields: [...artFrameFields, connectionField],
  },
  {
    key: "kataFriends",
    icon: "pet",
    matchers: officialDeviceTypes.kataFriends,
    supportsStatus: true,
    commands: [
      { label: "Change Mode", command: "mode", parameter: { type: "enum", options: [
        { label: "Kata everyday mode", value: "Normal" },
        { label: "Kata wait mode", value: "Standby" },
        { label: "Kata sleep mode", value: "Sleep" },
      ] } },
      { label: "Child Lock", command: "childLock", parameter: kataFeatureSwitch },
      { label: "Back Home", command: "backHome" },
      { label: "Album photo-taking", command: "pictureTaking", parameter: kataFeatureSwitch },
      { label: "Random snapshot", command: "snapshots", parameter: kataFeatureSwitch },
      { label: "Talk feature", command: "talk", parameter: kataFeatureSwitch },
    ],
    statusFields: [
      batteryField,
      connectionField,
      { key: "mode", label: "Mode", formatter: statusLabels({
        Normal: "Kata everyday mode", Standby: "Kata wait mode", Sleep: "Kata sleep mode",
      }) },
      { key: "status", label: "Status", formatter: statusLabels({
        Strolling: "Kata strolling", "Welcoming Home": "Kata welcoming home", "Wake-up Call": "Kata wake-up call",
        Sleeping: "Kata sleeping", Playing: "Kata playing", Returning: "Kata returning",
      }) },
      { key: "childLock", label: "Child Lock", formatter: formatSwitchStatus },
      { key: "hospitalized", label: "Service status", formatter: statusLabels({
        0: "Kata service normal", 1: "Kata service repair", 2: "Kata service maintenance", 3: "Kata service cleaning",
      }) },
    ],
  },
  {
    key: "aiMindClip",
    icon: "mic",
    matchers: officialDeviceTypes.aiMindClip,
    supportsStatus: true,
    statusFields: [
      batteryField,
      { key: "chargingStatus", label: "Charging status", formatter: statusLabels({ 0: "Not charging", 1: "Charging" }) },
      { key: "recordingStatus", label: "Recording status", formatter: statusLabels({ 0: "Not recording", 1: "Recording" }) },
      { key: "uploadStatus", label: "Upload status", formatter: statusLabels({ 0: "Not uploaded", 1: "Uploading" }) },
      { key: "hasUntransferredFiles", label: "Untransferred recordings", formatter: statusLabels({
        false: "No untransferred recordings", true: "Untransferred recordings available",
      }) },
    ],
  },
  {
    key: "walletFinder",
    matchers: officialDeviceTypes.walletFinder,
    supportsStatus: false,
    hide: true,
  },
];

export const deviceDefinitions = definitions;

const definitionsByName = new Map<string, DeviceDefinition>();
for (const definition of definitions) {
  for (const name of definition.matchers) definitionsByName.set(normalizeDeviceType(name), definition);
}

export const findDeviceDefinition = (deviceType?: string) => definitionsByName.get(normalizeDeviceType(deviceType));

// A manually entered command still needs its safety rules on unknown device aliases.
// Use the editable spec, not the fixed empty value for the clear-page button.
const sensitiveInputs = new Map(deviceDefinitions.flatMap(device =>
  (device.commands ?? []).filter(item => item.sensitive && item.parameter)
    .map(item => [item.command, item.parameter] as const)
));
export const getSensitiveCommandInput = (command: string) => sensitiveInputs.get(command);

const commandParameter = (deviceType: string | undefined, command: string) =>
  findDeviceDefinition(deviceType)?.commands?.find(item => item.command === command)?.parameter;

export const getCommandRange = (deviceType: string | undefined, command: string) => {
  const spec = commandParameter(deviceType, command);
  return spec?.type === "range" ? spec : undefined;
};

export const getCommandOptions = (deviceType: string | undefined, command: string) => {
  const spec = commandParameter(deviceType, command);
  return spec?.type === "enum" ? spec.options : [];
};

export const supportsDeviceStatus = (deviceType?: string, isInfraredRemote = false) =>
  !isInfraredRemote && findDeviceDefinition(deviceType)?.supportsStatus === true;

export const supportsEnvironmentStatus = (deviceType?: string, isInfraredRemote = false) =>
  !isInfraredRemote && findDeviceDefinition(deviceType)?.supportsEnvironmentStatus === true;

export const supportsOnOffConfirmation = (deviceType?: string, isInfraredRemote = false) =>
  !isInfraredRemote && findDeviceDefinition(deviceType)?.requiresOnOffConfirmation === true;

export const hasDeviceCommands = (deviceType?: string) => {
  const def = findDeviceDefinition(deviceType);
  return (def?.commands?.length || 0) > 0;
};

export const getStatusFieldsForDevice = (deviceType?: string) => findDeviceDefinition(deviceType)?.statusFields || [];

export function getDetailReadings(deviceType: string | undefined, status: Record<string, unknown>) {
  const definition = findDeviceDefinition(deviceType);
  status = mergeCameraImageFields(definition, status);
  const readings: Array<{ key: string; label: string; value: unknown }> = [];
  const add = (key: string, value: unknown, field?: DeviceStatusField) => {
    const raw = normalizeStatusValue(value);
    const formatted = field?.formatter ? field.formatter(raw, status, deviceType) : raw;
    readings.push({ key, label: field?.label ?? key, value: formatted });
  };
  for (const [key, value] of Object.entries(status)) {
    if (definition?.ignoredStatusKeys?.includes(key)) continue;
    const field = definition?.statusFields?.find(item => item.key === key);
    if (field?.subFields && value && typeof value === "object") {
      const object = value as Record<string, unknown>;
      const parts = field.subFields.filter(part => object[part.key] !== undefined || (field === latestImage && part.key === "imageUrl"));
      for (const part of parts) add(`${key}.${part.key}`, object[part.key], part);
      if (key === "filterElement") {
        for (const [name, reading] of Object.entries(object)) {
          if (!parts.some(part => part.key === name)) add(`${key}.${name}`, reading, { key: name, label: name });
        }
      } else if (!parts.length) {
        add(key, value, field);
      }
    } else {
      add(key, value, field);
    }
  }
  return readings;
}

export const shouldHideDevice = (deviceType?: string) => {
  const def = findDeviceDefinition(deviceType);
  return def?.hide === true;
};

// IR remoteType values have their own command set even when they share a physical model name.
interface RemoteDefinition {
  aliases: readonly string[];
  icon?: "tv" | "climate" | "light";
  power?: boolean;
  extra?: "ac" | "channel";
  buttons?: readonly DeviceCommandDefinition[];
}
const volume = [
  { command: "volumeAdd", label: "Volume +" },
  { command: "volumeSub", label: "Volume -" },
];
const playback = [
  { command: "setMute", label: "Toggle Mute" },
  { command: "Play", label: "Play" },
  { command: "Pause", label: "Pause" },
  { command: "Stop", label: "Stop" },
  { command: "Next", label: "Next" },
  { command: "Previous", label: "Previous" },
  { command: "FastForward", label: "Fast Forward" },
  { command: "Rewind", label: "Rewind" },
];

const remoteDefinitions: RemoteDefinition[] = [
  { aliases: ["others"], power: false },
  { aliases: ["air conditioner"], extra: "ac", icon: "climate" },
  {
    aliases: ["tv", "iptv/streamer", "iptv", "streamer", "set top box"],
    extra: "channel", icon: "tv",
    buttons: [...volume, { command: "channelAdd", label: "Channel +" }, { command: "channelSub", label: "Channel -" }],
  },
  { aliases: ["speaker"], buttons: [...playback, ...volume] },
  { aliases: ["dvd", "dvd player"], buttons: playback },
  { aliases: ["fan"], buttons: [
    { command: "swing", label: "Swing" },
    { command: "timer", label: "Timer" },
    { command: "lowSpeed", label: "Low" },
    { command: "middleSpeed", label: "Medium" },
    { command: "highSpeed", label: "High" },
  ] },
  { aliases: ["light"], icon: "light", buttons: [
    { command: "brightnessUp", label: "Brightness +" },
    { command: "brightnessDown", label: "Brightness -" },
  ] },
];

export const findRemoteDefinition = (remoteType?: string) =>
  remoteDefinitions.find(definition => definition.aliases.includes(normalizeDeviceType(remoteType)));
