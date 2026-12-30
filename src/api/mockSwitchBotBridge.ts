import { AnyDevice, DeviceListResponseBody, DeviceStatusResponseBody, InfraredRemote, SceneListResponseBody } from "./types";
import { deviceDefinitions, keypadParameterError, type ParameterSpec } from "../renderer/src/deviceDefinitions";

const HUB_ID = "mock-hub-all-types";

const sampleStatusValue = (key: string) => {
  const defaults: Record<string, any> = {
    temperature: 24.5,
    humidity: 48,
    battery: 88,
    slidePosition: 50,
    moving: false,
    calibrate: true,
    group: false,
    enableCloudService: true,
    position: 50,
    isStuck: false,
    doorStatus: 1,
    chargingStatus: "charging",
    deviceMode: "switchMode",
    waterBaseBattery: 80,
    sound: false,
    auto: true,
    direction: "up",
    lockState: "locked",
    doorState: "closed",
    power: "on",
    mode: "auto",
    fanSpeed: 60,
    oscillation: "on",
    verticalOscillation: "off",
    nightStatus: "off",
    brightness: 80,
    color: "255:255:255",
    mainLightPower: "on",
    colorLightPower: "off",
    mainLightColorTemp: 4000,
    mainLightBrightness: 75,
    colorLightBrightness: 30,
    colorLightRGB: "100:50:255",
    voltage: 110,
    electricityOfDay: 55,
    weight: 38,
    electricCurrent: 120,
    usedElectricity: 2,
    online: true,
    workingStatus: "StandBy",
    onlineStatus: "online",
    taskType: "standBy",
    colorTemperature: 4000,
    status: 0,
    switchStatus: 0,
    CO2: 600,
    lightLevel: 8,
    moveDetected: false,
    targetTemperature: 22,
    childLock: false,
    nebulizationEfficiency: 70,
    lackWater: false,
  };
  return defaults[key];
};

const isOn = (value: unknown) =>
  value === true || value === 1 || (typeof value === "string" && value.toLowerCase() === "on");

const updateCeilingLightPower = (status: DeviceStatusResponseBody) => {
  const poweredLights = Number(isOn(status.mainLightPower)) + Number(isOn(status.colorLightPower));
  status.power = poweredLights === 2 ? "on" : poweredLights === 1 ? "partial" : "off";
};

const enumAccepts = (parameterSpec: ParameterSpec | undefined, value: unknown) =>
  parameterSpec?.type === "enum" && parameterSpec.options.some(option => option.value === value);

function setRelayChannel(status: DeviceStatusResponseBody, channel: string, enabled: boolean) {
  const prefix = "switch" + channel;
  status[prefix + "Status"] = Number(enabled);
  status[prefix + "Power"] = enabled ? 13.2 : 0;
  status[prefix + "ElectricCurrent"] = enabled ? 120 : 0;
  status[prefix + "Voltage"] = 110;
}

const buildMockDeviceAndStatus = () => {
  const entries = deviceDefinitions
    .filter((def) => !def.hide && !def.legacyOnly)
    .map(def => {
      const deviceType = def.matchers[0] ?? def.key;
      const device: AnyDevice = {
        deviceId: `mock-${def.key}`,
        deviceName: `Demo · ${deviceType}`,
        deviceType,
        enableCloudService: true,
        hubDeviceId: HUB_ID,
      };
      const status: DeviceStatusResponseBody = {
        deviceId: device.deviceId,
        deviceType,
        hubDeviceId: HUB_ID,
      };
      def.statusFields?.forEach(field => {
        const value = sampleStatusValue(field.key);
        if (value !== undefined) status[field.key] = value;
      });
      if (def.key === "relaySwitchDual") {
        setRelayChannel(status, "1", false);
        setRelayChannel(status, "2", true);
      }
      if ("weight" in status) status.electricCurrent = 380;
      if ("switchStatus" in status && "power" in status) {
        status.power = 0;
        if ("electricCurrent" in status) status.electricCurrent = 0;
      }
      if (def.key === "evaporativeHumidifier") {
        status.mode = 5;
        status.drying = false;
        status.filterElement = { usedHours: 20, effectiveUsageHours: 240 };
      }
      if (def.key === "airPurifier") status.mode = 3;
      if (def.key === "smartRadiator") status.mode = 1;
      if (def.key === "fan" || def.key === "fan2Pro") status.mode = "direct";
      if (def.key === "contactSensor") status.openState = "close";
      if (def.key === "presenceSensor") status.detected = false;
      if (def.key === "kataFriends") Object.assign(status, {
        mode: "Normal", status: "Playing", hospitalized: 0, childLock: "off",
      });
      if (def.key === "rgbicwwCeilingLight") updateCeilingLightPower(status);
      if (def.key === "aiMindClip") Object.assign(status, {
        chargingStatus: 0, recordingStatus: 0, uploadStatus: 0, hasUntransferredFiles: false,
      });
      if (def.key === "aiArtFrame" || def.key === "aiArtFrame2") status.displayMode = 1;
      return { device, status };
    });

  return entries;
};

const mockDeviceEntries = buildMockDeviceAndStatus();

const mockDevices: AnyDevice[] = mockDeviceEntries.map((entry) => entry.device);

const mockInfraredRemotes: InfraredRemote[] = [
  {
    deviceId: "ir-tv",
    deviceName: "テレビ（モック）",
    remoteType: "TV",
    deviceType: "TV",
    hubDeviceId: HUB_ID,
    enableCloudService: true,
    isInfraredRemote: true,
  },
  {
    deviceId: "ir-ac",
    deviceName: "エアコン（モック）",
    remoteType: "Air Conditioner",
    deviceType: "Air Conditioner",
    hubDeviceId: HUB_ID,
    enableCloudService: true,
    isInfraredRemote: true,
  },
];

const mockStatuses: Record<string, DeviceStatusResponseBody> = mockDeviceEntries.reduce((acc, entry) => {
  acc[entry.device.deviceId] = entry.status;
  return acc;
}, {} as Record<string, DeviceStatusResponseBody>);
const mockArtFrameImageIndices: Record<string, number> = {};
// The demo restores the previous heating mode when its thermostat is turned on.
let lastHeatingMode = 1;

const scenes: SceneListResponseBody = [
  { sceneId: "scene-relax", sceneName: "リラックス" },
  { sceneId: "scene-good-morning", sceneName: "おはよう" },
  { sceneId: "scene-quick-off", sceneName: "全部オフ" },
];

const successResponse = <T>(body: T) => ({
  statusCode: 100,
  message: "mock success",
  body,
});

export const mockSwitchBotBridge = {
  async hasCredentials() { return true; },
  async validateCredentials() { return { success: false, error: "Demo mode" }; },
  async clearCredentials() { return { success: true }; },
  async getDevices(): Promise<{ success: boolean; data: { statusCode: number; message: string; body: DeviceListResponseBody } }> {
    const body: DeviceListResponseBody = {
      deviceList: mockDevices,
      infraredRemoteList: mockInfraredRemotes,
    };
    return { success: true, data: successResponse(body) };
  },
  async getDeviceStatus(deviceId: string) {
    const status = mockStatuses[deviceId];
    if (!status) {
      return { success: false, error: "Device not found" };
    }
    return { success: true, data: successResponse({ ...status }) };
  },
  async sendCommand(deviceId: string, command: string, parameter?: any) {
    const status = mockStatuses[deviceId];
    if (!status) {
      if (mockInfraredRemotes.some(remote => remote.deviceId === deviceId)) {
        return { success: true, data: successResponse({}) };
      }
      return { success: false, error: "Device not found" };
    }
    const declared = deviceDefinitions.find(def => "mock-" + def.key === deviceId);
    const commandDefinition = declared?.commands?.find(action => action.command === command);
    if (!declared || !commandDefinition) {
      return { success: false, error: "Unsupported demo command" };
    }
    const spec = commandDefinition.parameter;
    if (spec && "validateJson" in spec && spec.validateJson && !spec.validateJson(parameter)) {
      return { success: false, error: "Invalid command parameter" };
    }
    if (spec?.type === "text" && spec.validate && !spec.validate(String(parameter))) {
      return { success: false, error: "Invalid command parameter" };
    }
    switch (command) {
      case "turnOn":
      case "turnOff":
      case "toggle": {
        const on = (current: boolean) => command === "toggle" ? !current : command === "turnOn";
        if (declared.key === "relaySwitchDual") {
          if (!["1", "2"].includes(parameter)) return { success: false, error: "Invalid channel" };
          const field = "switch" + parameter + "Status";
          setRelayChannel(status, parameter, on(!!status[field]));
        } else if (declared.key === "rgbicwwCeilingLight") {
          const nextOn = command === "turnOn" || (command === "toggle" && status.power !== "on");
          status.mainLightPower = nextOn ? "on" : "off";
          status.colorLightPower = nextOn ? "on" : "off";
          updateCeilingLightPower(status);
        } else if (declared.key === "smartRadiator") {
          status.mode = command === "turnOff" ? 2 : lastHeatingMode;
        } else if ("weight" in status) {
          // The US model only reports measured watts; the Japanese model also has a power flag.
          const enabled = on(!!status.weight);
          if ("power" in status) status.power = enabled ? "on" : "off";
          status.weight = enabled ? sampleStatusValue("weight") : 0;
          status.electricCurrent = enabled ? 380 : 0;
        } else if ("switchStatus" in status) {
          status.switchStatus = Number(on(!!status.switchStatus));
          if ("power" in status) status.power = status.switchStatus ? 13.2 : 0;
          if ("electricCurrent" in status) status.electricCurrent = status.switchStatus ? sampleStatusValue("electricCurrent") : 0;
        } else if (declared.key === "garageDoor") status.doorStatus = on(status.doorStatus === 0) ? 0 : 1;
        else if (declared.controlFamily === "curtain") status.slidePosition = on(false) ? 0 : 100;
        else if ("power" in status) status.power = on(status.power === "on") ? "on" : "off";
        break;
      }
      case "setPosition": {
        const [direction, angle] = String(parameter).split(";");
        const position = Number(angle ?? String(parameter).split(",").pop());
        if (!Number.isFinite(position) || position < 0 || position > 100) {
          return { success: false, error: "Invalid position" };
        }
        if (angle) status.direction = direction;
        if (declared.key === "relaySwitchDual") status.position = position;
        else {
          status.slidePosition = position;
          status.moving = false;
        }
        break;
      }
      case "fullyOpen": status.slidePosition = 100; break;
      case "closeDown":
      case "closeUp":
        status.direction = command === "closeDown" ? "down" : "up";
        status.slidePosition = 0;
        break;
      case "setBrightness":
        status.power = "on";
        status.brightness = Number(parameter);
        break;
      case "setColorTemperature": status.colorTemperature = Number(parameter); break;
      case "setColor": status.color = parameter; break;
      case "turnOnMainLight":
      case "turnOffMainLight":
        status.mainLightPower = command === "turnOnMainLight" ? "on" : "off";
        updateCeilingLightPower(status);
        break;
      case "setMainLightBrightness": status.mainLightBrightness = Number(parameter); break;
      case "setMainLightColorTemp": status.mainLightColorTemp = Number(parameter); break;
      case "turnOnColorLight":
      case "turnOffColorLight":
        status.colorLightPower = command === "turnOnColorLight" ? "on" : "off";
        updateCeilingLightPower(status);
        break;
      case "setColorLightBrightness": status.colorLightBrightness = Number(parameter); break;
      case "setColorLightRGB": status.colorLightRGB = parameter; break;
      case "setNightLightMode": status.nightStatus = parameter; break;
      case "setWindMode": status.mode = parameter; break;
      case "setOscillation": status.oscillation = parameter; break;
      case "setVerticalOscillation": status.verticalOscillation = parameter; break;
      case "lock": status.lockState = "locked"; break;
      case "deadbolt":
      case "unlock": status.lockState = "unlocked"; break;
      case "mode":
      case "setMode":
        if (spec?.type === "enum" && !enumAccepts(spec, parameter)) {
          return { success: false, error: "Invalid mode" };
        }
        if (declared.key === "humidifier") {
          const range = spec?.type === "range" ? spec : undefined;
          const manualOutput = range && typeof parameter === "number" && Number.isInteger(parameter)
            && parameter >= range.min && parameter <= range.max;
          const preset = range?.presets?.some(item => item.parameter(range.defaultValue ?? range.min) === parameter);
          if (!manualOutput && !preset) return { success: false, error: "Invalid humidifier output" };
          status.auto = parameter === "auto";
          if (manualOutput) status.nebulizationEfficiency = parameter;
          else delete status.nebulizationEfficiency;
        }
        if (declared.key === "smartRadiator" && parameter !== 2) lastHeatingMode = parameter;
        if ("mode" in status) status.mode = parameter?.mode ?? parameter;
        break;
      case "addWaterForHumi":
        status.workingStatus = "StandBy";
        status.taskType = "fillWaterForHumi";
        break;
      case "selfClean": {
        if (!enumAccepts(commandDefinition.parameter, parameter)) {
          return { success: false, error: "Invalid cleaning mode" };
        }
        if (declared.key === "vacuumS30" && parameter === 3 && status.taskType !== "drying") break;
        status.taskType = ({ 1: "deepWashing", 2: "drying", 3: "standBy", 4: "collectDust" } as Record<number, string>)[parameter];
        status.workingStatus = parameter === 4 ? "InDustCollecting" : "StandBy";
        break;
      }
      case "childLock":
      case "setChildLock":
        if (!enumAccepts(commandDefinition.parameter, parameter)) {
          return { success: false, error: "Invalid child lock state" };
        }
        status.childLock = parameter;
        break;
      case "pictureTaking":
      case "snapshots":
      case "talk":
        if (!enumAccepts(commandDefinition.parameter, parameter)) {
          return { success: false, error: "Invalid feature state" };
        }
        break;
      case "backHome":
        if (parameter !== undefined && parameter !== "default") {
          return { success: false, error: "Invalid return-home parameter" };
        }
        status.status = "Returning";
        break;
      case "customQuote": {
        if (spec?.type !== "text" || typeof parameter !== "string"
          || (spec.required && !parameter.trim()) || (spec.validate && !spec.validate(parameter))) {
          return { success: false, error: "Invalid quote" };
        }
        break;
      }
      case "cancelCustom":
        if (parameter !== undefined && parameter !== "default") {
          return { success: false, error: "Invalid quote reset" };
        }
        break;
      case "customPage": {
        if (spec?.type !== "text" || typeof parameter !== "string"
          || (parameter !== "" && !parameter.trim()) || !spec.validate?.(parameter)) {
          return { success: false, error: "Invalid custom page" };
        }
        break;
      }
      case "setLightEffect": {
        const effectId = parameter && typeof parameter === "object" ? parameter.effectId : undefined;
        if (!parameter || typeof parameter !== "object" || Object.keys(parameter).length !== 1
          || !enumAccepts(commandDefinition.parameter, effectId)) {
          return { success: false, error: "Invalid light effect" };
        }
        break;
      }
      case "next":
      case "previous": {
        const index = mockArtFrameImageIndices[deviceId] ?? 0;
        mockArtFrameImageIndices[deviceId] = command === "next" ? index + 1 : Math.max(0, index - 1);
        status.imageUrl = `Mock image ${mockArtFrameImageIndices[deviceId] + 1}`;
        break;
      }
      case "deleteImage":
        if (!enumAccepts(commandDefinition.parameter, parameter)) {
          return { success: false, error: "Invalid image deletion mode" };
        }
        break;
      case "uploadImage": {
        status.imageUrl = "Mock uploaded image";
        break;
      }
      case "setWindSpeed": status.fanSpeed = Number(parameter); break;
      case "start":
      case "startClean":
        status.workingStatus = "Clearing";
        if ("taskType" in status) status.taskType = "cleanAll";
        break;
      case "dock":
        status.workingStatus = "GotoChargeBase";
        if ("taskType" in status) status.taskType = "backToCharge";
        break;
      case "pause":
      case "stop":
        if ("moving" in status) status.moving = false;
        if ("workingStatus" in status) status.workingStatus = "Paused";
        if ("taskType" in status) status.taskType = "standBy";
        break;
      // The API has no status field for these settings. Only simulate acceptance.
      case "changeParam": break;
      case "PowLevel":
      case "setVolume":
      case "setManualModeTemperature":
        if (spec?.type !== "range" || !Number.isInteger(parameter) || parameter < spec.min || parameter > spec.max) {
          return { success: false, error: "Invalid setting" };
        }
        break;
      case "createKey":
      case "deleteKey": {
        const error = keypadParameterError(command, parameter);
        if (error) return { success: false, error };
        break;
      }
      case "enableMotionDetection":
      case "disableMotionDetection":
        if (parameter !== undefined && parameter !== "default") {
          return { success: false, error: "Invalid motion detection parameter" };
        }
        break;
      case "press": break;
      default: return { success: false, error: "Unsupported demo command" };
    }
    return { success: true, data: successResponse({}) };
  },
  async getScenes(): Promise<{ success: boolean; data: { statusCode: number; message: string; body: SceneListResponseBody } }> {
    return { success: true, data: successResponse(scenes) };
  },
  async executeScene(sceneId: string) {
    if (!scenes.find((scene) => scene.sceneId === sceneId)) {
      return { success: false, error: "Scene not found" };
    }
    return { success: true, data: successResponse({}) };
  },
};
