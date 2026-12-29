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
      /** Dedicated buttons can send a preset instead of the slider value. */
      presets?: Array<{ label: string; parameter: (value: number) => unknown }>;
    }
  | {
      type: "enum";
      options: Array<{ label: string; value: any }>;
      defaultValue?: any;
    }
  | {
      type: "text";
      defaultValue?: string;
      required?: boolean;
      placeholder?: string;
      helperText?: string;
      parseAsJson?: boolean;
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
  formatter?: (value: any, fullStatus?: Record<string, any>) => string | undefined;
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

const tempHumidityFields: DeviceStatusField[] = [
  {
    key: "temperature",
    label: "Temp",
    unit: "°C",
    formatter: (value) => (value === undefined || value === null ? "—" : `${Number(value).toFixed(1)}°C`),
  },
  {
    key: "humidity",
    label: "Humidity",
    unit: "%",
    formatter: (value) => (value === undefined || value === null ? "—" : `${value}%`),
  },
];

const wattageField: DeviceStatusField = {
  key: "power", label: "Current power",
  formatter: (v) => Number.isFinite(v) ? `${v.toFixed(1)} W` : undefined,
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
      helperText: "Use a 6-12 digit password. Include startTime and endTime for timeLimit/disposable keys.",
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

const humidityPreset = (label: string, mode: number) => ({
  label,
  parameter: (targetHumidify: number) => ({ mode, targetHumidify }),
});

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
      { key: "battery", label: "Battery", formatter: v => typeof v === "number" ? `${v}%` : undefined },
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
      { key: "slidePosition", label: "Pos", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
      { key: "moving", label: "Moving" },
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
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
          helperText: "direction: up/down, position 0-100 (multiple of 2)",
        },
      },
      { label: "Fully Open", command: "fullyOpen" },
      { label: "Close Up", command: "closeUp" },
      { label: "Close Down", command: "closeDown" },
    ],
    statusFields: [
      { key: "calibrate", label: "Calibrated", detailOnly: true },
      { key: "group", label: "Group", detailOnly: true },
      { key: "slidePosition", label: "Pos", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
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
        parameter: { type: "range", min: 0, max: 100, defaultValue: 0, displayFormatter: (v) => `${Math.round(v)}%` },
      },
    ],
    statusFields: [
      { key: "calibrate", label: "Calibrated", detailOnly: true },
      { key: "slidePosition", label: "Pos", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
      { key: "moving", label: "Moving" },
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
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
      { key: "lockState", label: "Lock" },
      { key: "doorState", label: "Door" },
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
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
      { key: "lockState", label: "Lock" },
      { key: "doorState", label: "Door" },
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
      { key: "onlineStatus", label: "Online" },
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
      { key: "lockState", label: "Lock" },
      { key: "doorState", label: "Door" },
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
      { key: "onlineStatus", label: "Online" },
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
      { key: "lockState", label: "Lock" },
      { key: "doorState", label: "Door" },
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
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
      { key: "lockState", label: "Lock" },
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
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
      { key: "lockState", label: "Lock" },
      { key: "doorState", label: "Door" },
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
      { key: "onlineStatus", label: "Online" },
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
      { key: "switchStatus", label: "Switch", formatter: (v) => (v === undefined || v === null ? undefined : Number(v) === 1 ? "On" : "Off") },
      { key: "voltage", label: "Voltage", formatter: (v) => (typeof v === "number" ? `${v.toFixed(1)} V` : undefined) },
      wattageField,
      { key: "electricCurrent", label: "Current", formatter: (v) => (typeof v === "number" ? `${v} mA` : undefined) },
      { key: "usedElectricity", label: "Used Electricity" },
      { key: "onlineStatus", label: "Online" },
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
    statusFields: [{ key: "power", label: "Power" }, { key: "switchStatus", label: "Switch" }],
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
      { key: "switchStatus", label: "Switch", formatter: (v) => (v === undefined || v === null ? undefined : Number(v) === 1 ? "On" : "Off") },
      { key: "voltage", label: "Voltage", formatter: (v) => (typeof v === "number" ? `${v.toFixed(1)} V` : undefined) },
      wattageField,
      { key: "electricCurrent", label: "Current", formatter: (v) => (typeof v === "number" ? `${v} mA` : undefined) },
      { key: "usedElectricity", label: "Used Electricity" },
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
      { key: "switchStatus", label: "Switch", formatter: (v) => (v === undefined || v === null ? undefined : Number(v) === 1 ? "On" : "Off") },
      { key: "voltage", label: "Voltage", formatter: (v) => (typeof v === "number" ? `${v.toFixed(1)} V` : undefined) },
      wattageField,
      { key: "electricCurrent", label: "Current", formatter: (v) => (typeof v === "number" ? `${v} mA` : undefined) },
      { key: "usedElectricity", label: "Used Electricity" },
      { key: "onlineStatus", label: "Online" },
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
    commands: [
      ...powerCommands,
      {
        label: "Set Mode",
        command: COMMAND_SET_MODE,
        parameter: {
          type: "enum",
          options: [
            { label: "Toggle", value: 0 },
            { label: "Edge", value: 1 },
            { label: "Detached", value: 2 },
            { label: "Momentary", value: 3 },
          ],
          defaultValue: 0,
        },
      },
    ],
    statusFields: [
      { key: "voltage", label: "Voltage", formatter: (v) => (typeof v === "number" ? `${v.toFixed(1)} V` : undefined) },
      wattageField,
      { key: "usedElectricity", label: "Used Electricity" },
      { key: "electricCurrent", label: "Current", formatter: (v) => (typeof v === "number" ? `${v} mA` : undefined) },
      { key: "switchStatus", label: "Power", formatter: (v) => (v === undefined || v === null ? undefined : Number(v) === 1 ? "On" : "Off") },
    ],
  },
  {
    key: "relaySwitchSinglePm",
    icon: "plug",
    matchers: officialDeviceTypes.relaySwitchSinglePm,
    supportsStatus: true,
    commands: [
      ...powerCommands,
      {
        label: "Set Mode",
        command: COMMAND_SET_MODE,
        parameter: {
          type: "enum",
          options: [
            { label: "Toggle", value: 0 },
            { label: "Edge", value: 1 },
            { label: "Detached", value: 2 },
            { label: "Momentary", value: 3 },
          ],
          defaultValue: 0,
        },
      },
    ],
    statusFields: [
      { key: "switchStatus", label: "Power", formatter: (v) => (v === undefined || v === null ? undefined : Number(v) === 1 ? "On" : "Off") },
      { key: "voltage", label: "Voltage", formatter: (v) => (typeof v === "number" ? `${v.toFixed(1)} V` : undefined) },
      wattageField,
      { key: "usedElectricity", label: "Used Electricity" },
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
        label: "Set Mode",
        command: COMMAND_SET_MODE,
        parameter: {
          type: "text",
          defaultValue: "1;0",
          validate: value => /^[12];[0-3]$/.test(value),
          placeholder: "channel;mode (e.g. 1;0)",
          helperText: "Mode: 0 toggle, 1 edge, 2 detached, 3 momentary",
        },
      },
      {
        label: "Set Position",
        command: COMMAND_SET_POSITION,
        parameter: { type: "range", min: 0, max: 100, defaultValue: 0, displayFormatter: (v) => `${Math.round(v)}%` },
      },
    ],
    statusFields: [
      { key: "switch1Status", label: "Channel 1", formatter: (v) => (v === undefined || v === null ? undefined : Number(v) === 1 ? "On" : "Off") },
      { key: "switch2Status", label: "Channel 2", formatter: (v) => (v === undefined || v === null ? undefined : Number(v) === 1 ? "On" : "Off") },
      { key: "switch1Voltage", label: "Channel 1 Voltage", formatter: (v) => (typeof v === "number" ? `${v.toFixed(1)} V` : undefined) },
      { key: "switch2Voltage", label: "Channel 2 Voltage", formatter: (v) => (typeof v === "number" ? `${v.toFixed(1)} V` : undefined) },
      { key: "switch1Power", label: "Channel 1 Power", formatter: (v) => (typeof v === "number" ? `${v.toFixed(1)} W` : undefined) },
      { key: "switch2Power", label: "Channel 2 Power", formatter: (v) => (typeof v === "number" ? `${v.toFixed(1)} W` : undefined) },
      { key: "switch1UsedElectricity", label: "Channel 1 Used Electricity" },
      { key: "switch2UsedElectricity", label: "Channel 2 Used Electricity" },
      { key: "switch1ElectricCurrent", label: "Channel 1 Current", formatter: (v) => (typeof v === "number" ? `${v} mA` : undefined) },
      { key: "switch2ElectricCurrent", label: "Channel 2 Current", formatter: (v) => (typeof v === "number" ? `${v} mA` : undefined) },
      { key: "online", label: "Online" },
      { key: "calibrate", label: "Calibrated" },
      { key: "position", label: "Position", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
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
      { key: "online", label: "Online" },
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
      { key: "childLock", label: "Child Lock" },
      { key: "sound", label: "Sound", detailOnly: true },
      { key: "power", label: "Power" },
      { key: "humidity", label: "Humidity", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
      { key: "temperature", label: "Temp", formatter: (v) => (v === undefined ? "—" : `${Number(v).toFixed(1)}°C`) },
      { key: "nebulizationEfficiency", label: "Output", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
      { key: "lackWater", label: "Water", formatter: (v) => (v === undefined || v === null ? undefined : v ? "Empty" : "OK") },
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
          presets: [
            humidityPreset("Auto", 7), humidityPreset("Humidity", 5),
            humidityPreset("Sleep", 6), humidityPreset("Dry", 8),
            humidityPreset("Level 4", 1), humidityPreset("Level 3", 2),
            humidityPreset("Level 2", 3), humidityPreset("Level 1", 4),
          ],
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
      { key: "filterElement", label: "Filter", detailOnly: true },
      { key: "power", label: "Power" },
      { key: "humidity", label: "Humidity", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
      { key: "mode", label: "Mode" },
      { key: "drying", label: "Drying" },
      { key: "childLock", label: "ChildLock" },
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
          helperText: "mode 1 normal, 2 auto, 3 sleep, 4 pet; fanGear 1-3 when mode=1",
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
      { key: "mode", label: "Mode" },
      { key: "childLock", label: "ChildLock" },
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
          type: "range",
          min: 0,
          max: 5,
          defaultValue: 1,
          displayFormatter: (v) => `${Math.round(v)}`,
        },
      },
      {
        label: "Set Manual Temperature",
        command: "setManualModeTemperature",
        parameter: { type: "range", min: 4, max: 35, defaultValue: 21, displayFormatter: (v) => `${v}°C` },
      },
    ],
    statusFields: [
      { key: "temperature", label: "Temp", formatter: (v) => (v === undefined || v === null ? undefined : `${v}°C`) },
      { key: "mode", label: "Mode", formatter: (v) => (v === undefined || v === null ? undefined : String(v)) },
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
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
          helperText: "Power (on/off), mode (1-2), speed (1-4), swing (0-120)",
          validate: value => /^(on|off),[12],[1-4],(\d{1,2}|1[01]\d|120)$/.test(value),
        },
      },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      { key: "mode", label: "Mode" },
      { key: "speed", label: "Speed" },
      { key: "shaking", label: "Osc" },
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
      {
        label: "Wind Mode",
        command: "setWindMode",
        parameter: {
          type: "enum",
          options: [
            { label: "Direct", value: "direct" },
            { label: "Natural", value: "natural" },
            { label: "Sleep", value: "sleep" },
            { label: "Baby", value: "baby" },
          ],
          defaultValue: "direct",
        },
      },
      {
        label: "Wind Speed",
        command: "setWindSpeed",
        parameter: { type: "range", min: 1, max: 100, defaultValue: 50, displayFormatter: (v) => `${Math.round(v)}` },
      },
    ],
    statusFields: [
      { key: "nightStatus", label: "Nightlight" },
      { key: "verticalOscillation", label: "Vertical Oscillation", detailOnly: true },
      { key: "chargingStatus", label: "Charging", detailOnly: true },
      { key: "power", label: "Power" },
      { key: "mode", label: "Mode" },
      { key: "fanSpeed", label: "Speed" },
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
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
      { key: "workingStatus", label: "Status" },
      { key: "onlineStatus", label: "Online" },
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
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
      {
        label: "Start Clean",
        command: "startClean",
        parameter: {
          type: "text",
          defaultValue: '{"action":"sweep","param":{"fanLevel":1,"times":1}}',
          parseAsJson: true,
          helperText: "action sweep/mop, fanLevel 1-4, times 1+",
        },
      },
      { label: "Pause", command: "pause" },
      { label: "Dock", command: "dock" },
      { label: "Set Volume", command: "setVolume", parameter: { type: "range", min: 0, max: 100, defaultValue: 50 } },
      {
        label: "Change Params",
        command: "changeParam",
        parameter: {
          type: "text",
          defaultValue: '{"fanLevel":1,"waterLevel":1,"times":1}',
          parseAsJson: true,
          helperText: "fanLevel 1-4, waterLevel 1-2, times 1+",
        },
      },
    ],
    statusFields: [
      { key: "workingStatus", label: "Status" },
      { key: "taskType", label: "Task" },
      { key: "onlineStatus", label: "Online" },
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
    ],
  },
  {
    key: "vacuumAdvancedK10Combo",
    icon: "vacuum",
    matchers: [...officialDeviceTypes.vacuumAdvancedK10Combo, "K10+ Pro Combo"],
    supportsStatus: true,
    commands: [
      {
        label: "Start Clean",
        command: "startClean",
        parameter: {
          type: "text",
          defaultValue: '{"action":"sweep","param":{"fanLevel":1,"times":1}}',
          parseAsJson: true,
          helperText: "action sweep/mop, fanLevel 1-4, times 1+",
        },
      },
      { label: "Pause", command: "pause" },
      { label: "Dock", command: "dock" },
      { label: "Set Volume", command: "setVolume", parameter: { type: "range", min: 0, max: 100, defaultValue: 50 } },
      {
        label: "Change Params",
        command: "changeParam",
        parameter: {
          type: "text",
          defaultValue: '{"fanLevel":1,"times":1}',
          parseAsJson: true,
          helperText: "fanLevel 1-4, times 1+",
        },
      },
    ],
    statusFields: [
      { key: "workingStatus", label: "Status" },
      { key: "taskType", label: "Task" },
      { key: "onlineStatus", label: "Online" },
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
    ],
  },
  {
    key: "vacuumS10S20",
    icon: "vacuum",
    matchers: [...officialDeviceTypes.vacuumS10S20, "Floor Cleaning Robot S10", "Floor Cleaning Robot S20", "S20"],
    supportsStatus: true,
    commands: [
      {
        label: "Start Clean",
        command: "startClean",
        parameter: {
          type: "text",
          defaultValue: '{"action":"sweep","param":{"fanLevel":1,"waterLevel":1,"times":1}}',
          parseAsJson: true,
          helperText: "action sweep/sweep_mop, fanLevel 1-4, waterLevel 1-2",
        },
      },
      { label: "Add Water", command: "addWaterForHumi" },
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
            { label: "Dry", value: 2 },
            { label: "Terminate", value: 3 },
          ],
          defaultValue: 1,
        },
      },
      {
        label: "Change Params",
        command: "changeParam",
        parameter: {
          type: "text",
          defaultValue: '{"fanLevel":1,"waterLevel":1,"times":1}',
          parseAsJson: true,
          helperText: "fanLevel 1-4, waterLevel 1-2, times 1+",
        },
      },
    ],
    statusFields: [
      { key: "waterBaseBattery", label: "Water Base Battery", formatter: v => typeof v === "number" ? `${v}%` : undefined },
      { key: "taskType", label: "Task" },
      { key: "workingStatus", label: "Status" },
      { key: "onlineStatus", label: "Online" },
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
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
      {
        label: "Start Clean",
        command: "startClean",
        parameter: {
          type: "text",
          defaultValue: '{"action":"sweep","param":{"fanLevel":1,"times":1}}',
          parseAsJson: true,
          helperText: "action sweep/mop, fanLevel 1-4, times 1+",
        },
      },
      { label: "Pause", command: "pause" },
      { label: "Dock", command: "dock" },
      { label: "Set Volume", command: "setVolume", parameter: { type: "range", min: 0, max: 100, defaultValue: 50 } },
      {
        label: "Change Params",
        command: "changeParam",
        parameter: {
          type: "text",
          defaultValue: '{"fanLevel":1,"waterLevel":1,"times":1}',
          parseAsJson: true,
          helperText: "fanLevel 1-4, waterLevel 1-2, times 1+",
        },
      },
    ],
    statusFields: [
      { key: "enableCloudService", label: "Cloud service", detailOnly: true },
      { key: "workingStatus", label: "Status" },
      { key: "onlineStatus", label: "Online" },
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
      { key: "taskType", label: "Task" },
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
      { key: "onlineStatus", label: "Online" },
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
      { key: "online", label: "Online" },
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
      { label: "Color", command: COMMAND_SET_COLOR, parameter: { type: "text", defaultValue: "255:255:255", placeholder: "R:G:B (0-255)" } },
      { label: "Light Effect", command: "setLightEffect", supplemental: true, parameter: { type: "range", min: 0, max: 25, step: 1, defaultValue: 0, mapValue: effectId => ({ effectId }) } },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      { key: "brightness", label: "Brightness", formatter: (v) => (v === undefined ? "—" : `${v}%`) },
      { key: "color", label: "Color" },
      { key: "colorTemperature", label: "ColorTemp", formatter: (v) => (v === undefined ? "—" : `${v}K`) },
      { key: "onlineStatus", label: "Online" },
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
      { key: "onlineStatus", label: "Online" },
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
          if (value === undefined || value === null) return "—";
          return Number(value) === 1 ? "Leak detected" : "Dry";
        },
      },
      { key: "battery", label: "Battery", formatter: (value) => (value === undefined ? "—" : `${value}%`) },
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
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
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
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
      ...tempHumidityFields,
      { key: "CO2", label: "CO2", formatter: (value) => (value === undefined || value === null ? undefined : `${value} ppm`) },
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
      { key: "lightLevel", label: "Light", formatter: (value) => (value === undefined ? "—" : `${value}`) },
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
      { key: "lightLevel", label: "Light", formatter: (value) => (value === undefined || value === null ? undefined : `${value}`) },
      { key: "moveDetected", label: "Motion", formatter: (value) => (value === undefined || value === null ? undefined : value ? "Detected" : "Idle") },
      { key: "onlineStatus", label: "Online" },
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
      { key: "online", label: "Online", formatter: (v) => (v === undefined || v === null ? undefined : String(v)) },
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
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
      { key: "battery", label: "Battery", formatter: v => typeof v === "number" ? `${v}%` : undefined },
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
      { key: "onlineStatus", label: "Online" },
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
      {
        label: "Start Clean",
        command: "startClean",
        parameter: {
          type: "text",
          defaultValue: '{"action":"sweep","param":{"fanLevel":1,"waterLevel":1,"times":1}}',
          parseAsJson: true,
          required: true,
          helperText: "action sweep/sweep_mop, fanLevel 1-4, waterLevel 1-2, times 1+",
        },
      },
      { label: "Pause", command: "pause" },
      { label: "Dock", command: "dock" },
      { label: "Set Volume", command: "setVolume", parameter: { type: "range", min: 0, max: 100, defaultValue: 50 } },
      { label: "Self Clean", command: "selfClean", parameter: { type: "enum", options: [{ label: "Wash Mop", value: 1 }, { label: "Dry", value: 2 }, { label: "Terminate", value: 3 }], defaultValue: 1 } },
      {
        label: "Change Params",
        command: "changeParam",
        parameter: { type: "text", defaultValue: '{"fanLevel":1,"waterLevel":1,"times":1}', parseAsJson: true, required: true },
      },
    ],
    statusFields: [
      { key: "workingStatus", label: "Status" },
      { key: "onlineStatus", label: "Online" },
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
      { key: "waterBaseBattery", label: "Water Base Battery", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
      { key: "taskType", label: "Task" },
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
      { label: "Nightlight", command: "setNightLightMode", parameter: { type: "enum", options: [{ label: "Off", value: "off" }, { label: "Bright", value: "0" }, { label: "Soft", value: "1" }], defaultValue: "off" } },
      { label: "Wind Mode", command: "setWindMode", parameter: { type: "enum", options: [{ label: "Direct", value: "direct" }, { label: "Natural", value: "natural" }, { label: "Sleep", value: "sleep" }, { label: "Hurricane", value: "hurricane" }], defaultValue: "direct" } },
      { label: "Wind Speed", command: "setWindSpeed", parameter: { type: "range", min: 1, max: 100, defaultValue: 50 } },
      { id: "setOscillation:on", label: "Horizontal Oscillation On", command: "setOscillation", fixedParameter: "on" },
      { id: "setOscillation:off", label: "Horizontal Oscillation Off", command: "setOscillation", fixedParameter: "off" },
      { id: "setVerticalOscillation:on", label: "Vertical Oscillation On", command: "setVerticalOscillation", fixedParameter: "on" },
      { id: "setVerticalOscillation:off", label: "Vertical Oscillation Off", command: "setVerticalOscillation", fixedParameter: "off" },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      { key: "mode", label: "Mode" },
      { key: "onlineStatus", label: "Online" },
      { key: "nightStatus", label: "Nightlight" },
      { key: "oscillation", label: "Oscillation" },
      { key: "verticalOscillation", label: "Vertical Oscillation" },
      { key: "chargingStatus", label: "Charging" },
      { key: "fanSpeed", label: "Speed" },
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
      { label: "Light Effect", command: "setLightEffect", parameter: { type: "text", required: true, parseAsJson: true, placeholder: '{"effectId":1}' } },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      { key: "onlineStatus", label: "Online" },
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
      { label: "Light Effect", command: "setLightEffect", parameter: { type: "text", required: true, parseAsJson: true, placeholder: '{"effectId":1}' } },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      { key: "onlineStatus", label: "Online" },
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
      { label: "Light Effect", command: "setLightEffect", parameter: { type: "text", required: true, parseAsJson: true, placeholder: '{"effectId":1}' } },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      { key: "onlineStatus", label: "Online" },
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
      { label: "Light Effect", command: "setLightEffect", parameter: { type: "text", required: true, parseAsJson: true, placeholder: '{"effectId":1}' } },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      { key: "onlineStatus", label: "Online" },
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
      { label: "Light Effect", command: "setLightEffect", parameter: { type: "text", required: true, parseAsJson: true, placeholder: '{"effectId":1}' } },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      { key: "onlineStatus", label: "Online" },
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
      { label: "Main Light Brightness", command: "setMainLightBrightness", parameter: { type: "range", min: 1, max: 100, defaultValue: 80 } },
      { label: "Main Light Color Temperature", command: "setMainLightColorTemp", parameter: { type: "range", min: 2700, max: 6500, step: 100, defaultValue: 4000 } },
      { label: "Color Light Brightness", command: "setColorLightBrightness", parameter: { type: "range", min: 1, max: 100, defaultValue: 80 } },
      { label: "Color Light RGB", command: "setColorLightRGB", parameter: rgbParameter },
      { label: "Light Effect", command: "setLightEffect", parameter: { type: "text", required: true, parseAsJson: true, placeholder: '{"effectId":1}' } },
    ],
    statusFields: [
      { key: "power", label: "Power" },
      { key: "onlineStatus", label: "Online" },
      { key: "mainLightPower", label: "Main Light" },
      { key: "mainLightBrightness", label: "Main Light Brightness" },
      { key: "mainLightColorTemp", label: "Main Light Color Temperature" },
      { key: "colorLightPower", label: "Color Light" },
      { key: "colorLightBrightness", label: "Color Light Brightness" },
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
      { key: "onlineStatus", label: "Online" },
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
      { key: "moveDetected", label: "Motion", formatter: (v) => (v === undefined || v === null ? undefined : v ? "Detected" : "Idle") },
      { key: "brightness", label: "Brightness" },
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
    ],
  },
  {
    key: "contactSensor",
    icon: "contact",
    matchers: officialDeviceTypes.contactSensor,
    supportsStatus: true,
    statusFields: [
      { key: "openState", label: "Contact" },
      { key: "moveDetected", label: "Motion", formatter: (v) => (v === undefined || v === null ? undefined : v ? "Detected" : "Idle") },
      { key: "brightness", label: "Brightness" },
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
    ],
  },
  {
    key: "presenceSensor",
    icon: "motion",
    matchers: officialDeviceTypes.presenceSensor,
    supportsStatus: true,
    statusFields: [
      { key: "detected", label: "Presence", formatter: (v) => (v === undefined || v === null ? undefined : v ? "Detected" : "Idle") },
      { key: "lightLevel", label: "Light" },
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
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
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
      { key: "chargingStatus", label: "Charging" },
    ],
  },
  {
    key: "camera",
    icon: "camera",
    matchers: officialDeviceTypes.camera,
    supportsStatus: true,
    statusFields: [
      { key: "latestImage", label: "Latest Image" },
      { key: "imageUrl", label: "Image URL" },
      { key: "expireAt", label: "Expires" },
    ],
  },
  {
    key: "outdoorCamera3K",
    icon: "camera",
    matchers: officialDeviceTypes.outdoorCamera3K,
    supportsStatus: true,
    statusFields: [{ key: "latestImage", label: "Latest Image" }],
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
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
      { key: "online", label: "Online" },
      { key: "latestImage", label: "Latest Image" },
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
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
      { key: "online", label: "Online" },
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
    statusFields: [{ key: "onlineStatus", label: "Online" }],
  },
  {
    key: "hub4",
    icon: "hub",
    matchers: officialDeviceTypes.hub4,
    supportsStatus: true,
    supportsEnvironmentStatus: true,
    statusFields: [
      ...tempHumidityFields,
      { key: "lightLevel", label: "Light", formatter: (v) => (v === undefined || v === null ? undefined : String(v)) },
      { key: "moveDetected", label: "Motion", formatter: (v) => (v === undefined || v === null ? undefined : v ? "Detected" : "Idle") },
      { key: "onlineStatus", label: "Online" },
    ],
  },
  {
    key: "homeClimatePanel",
    icon: "sensors",
    matchers: officialDeviceTypes.homeClimatePanel,
    supportsStatus: true,
    supportsEnvironmentStatus: true,
    statusFields: [
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
      ...tempHumidityFields,
      { key: "moveDetected", label: "Motion", formatter: (v) => (v === undefined || v === null ? undefined : v ? "Detected" : "Idle") },
      { key: "brightness", label: "Brightness" },
    ],
  },
  {
    key: "weatherStation",
    icon: "sensors",
    matchers: officialDeviceTypes.weatherStation,
    supportsStatus: true,
    supportsEnvironmentStatus: true,
    statusFields: [
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
      ...tempHumidityFields,
    ],
  },
  {
    key: "aiArtFrame",
    icon: "frame",
    matchers: officialDeviceTypes.aiArtFrame,
    supportsStatus: true,
    commands: [
      { label: "Next", command: "next" },
      { label: "Previous", command: "previous" },
      { label: "Delete Image", command: "deleteImage", requiresConfirmation: true, sensitive: true, parameter: { type: "text", required: true, parseAsJson: true, placeholder: "Image ID JSON" } },
      { label: "Upload Image", command: "uploadImage", parameter: { type: "text", required: true, parseAsJson: true, placeholder: "Image URL JSON" } },
    ],
    statusFields: [
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
      { key: "displayMode", label: "Display Mode" },
      { key: "imageUrl", label: "Image URL" },
    ],
  },
  {
    key: "aiArtFrame2",
    icon: "frame",
    matchers: officialDeviceTypes.aiArtFrame2,
    supportsStatus: true,
    commands: [
      { label: "Next", command: "next" },
      { label: "Previous", command: "previous" },
      { label: "Delete Image", command: "deleteImage", requiresConfirmation: true, sensitive: true, parameter: { type: "text", required: true, parseAsJson: true, placeholder: "Image ID JSON" } },
      { label: "Upload Image", command: "uploadImage", parameter: { type: "text", required: true, parseAsJson: true, placeholder: "Image URL JSON" } },
    ],
    statusFields: [
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
      { key: "displayMode", label: "Display Mode" },
      { key: "imageUrl", label: "Image URL" },
      { key: "onlineStatus", label: "Online" },
    ],
  },
  {
    key: "kataFriends",
    icon: "pet",
    matchers: officialDeviceTypes.kataFriends,
    supportsStatus: true,
    commands: [
      { label: "Change Mode", command: "mode", parameter: { type: "text", required: true } },
      { label: "Child Lock", command: "childLock", parameter: { type: "enum", options: [{ label: "Enable", value: true }, { label: "Disable", value: false }], defaultValue: true } },
      { label: "Back Home", command: "backHome" },
      { label: "Take Picture", command: "pictureTaking" },
      { label: "Take Snapshot", command: "snapshots" },
      { label: "Talk", command: "talk" },
    ],
    statusFields: [
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
      { key: "onlineStatus", label: "Online" },
      { key: "mode", label: "Mode" },
      { key: "status", label: "Status" },
      { key: "childLock", label: "Child Lock" },
      { key: "hospitalized", label: "Hospitalized" },
    ],
  },
  {
    key: "aiMindClip",
    icon: "mic",
    matchers: officialDeviceTypes.aiMindClip,
    supportsStatus: true,
    statusFields: [
      { key: "battery", label: "Battery", formatter: (v) => (v === undefined || v === null ? undefined : `${v}%`) },
      { key: "chargingStatus", label: "Charging" },
      { key: "recordingStatus", label: "Recording" },
      { key: "uploadStatus", label: "Upload" },
      { key: "hasUntransferredFiles", label: "Files Pending" },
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
  { command: "setMute", label: "Mute" },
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
