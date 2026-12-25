import { AnyDevice, DeviceListResponseBody, DeviceStatusResponseBody, InfraredRemote, SceneListResponseBody } from "./types";
import { deviceDefinitions } from "../renderer/src/deviceDefinitions";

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
    workingStatus: "docked",
    onlineStatus: "online",
    taskType: "cleaning",
    colorTemperature: 4000,
    status: 0,
    switchStatus: 0,
    switch1Status: 0,
    switch2Status: 1,
    CO2: 600,
    lightLevel: 30,
    moveDetected: false,
    targetTemperature: 22,
    childLock: false,
    nebulizationEfficiency: 70,
    lackWater: false,
  };
  return defaults[key];
};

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
      if ("switchStatus" in status && "power" in status) status.power = 0;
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
    if (!declared?.commands?.some(action => action.command === command)) {
      return { success: false, error: "Unsupported demo command" };
    }
    switch (command) {
      case "turnOn":
      case "turnOff":
      case "toggle": {
        const on = (current: boolean) => command === "toggle" ? !current : command === "turnOn";
        if (declared.key === "relaySwitchDual") {
          if (!["1", "2"].includes(parameter)) return { success: false, error: "Invalid channel" };
          const field = "switch" + parameter + "Status";
          status[field] = Number(on(!!status[field]));
        } else if ("switchStatus" in status) {
          status.switchStatus = Number(on(!!status.switchStatus));
          if ("power" in status) status.power = status.switchStatus ? 13.2 : 0;
        }
        else if (declared.key === "garageDoor") status.doorStatus = on(status.doorStatus === 0) ? 0 : 1;
        else if (declared.controlFamily === "curtain") status.slidePosition = on(false) ? 0 : 100;
        else status.power = on(status.power === "on") ? "on" : "off";
        break;
      }
      case "setPosition": {
        const spec = declared.commands.find(item => item.command === command)?.parameter;
        if (spec?.type === "text" && spec.validate && !spec.validate(String(parameter))) {
          return { success: false, error: "Invalid position" };
        }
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
      case "turnOffMainLight": status.mainLightPower = command === "turnOnMainLight" ? "on" : "off"; break;
      case "setMainLightBrightness": status.mainLightBrightness = Number(parameter); break;
      case "setMainLightColorTemp": status.mainLightColorTemp = Number(parameter); break;
      case "turnOnColorLight":
      case "turnOffColorLight": status.colorLightPower = command === "turnOnColorLight" ? "on" : "off"; break;
      case "setColorLightBrightness": status.colorLightBrightness = Number(parameter); break;
      case "setColorLightRGB": status.colorLightRGB = parameter; break;
      case "setNightLightMode": status.nightStatus = parameter; break;
      case "setWindMode": status.mode = parameter; break;
      case "setOscillation": status.oscillation = parameter; break;
      case "setVerticalOscillation": status.verticalOscillation = parameter; break;
      case "lock":
      case "deadbolt":
      case "unlock": status.lockState = command === "unlock" ? "unlocked" : "locked"; break;
      case "setMode": status.mode = parameter?.mode ?? parameter; break;
      case "childLock":
      case "setChildLock": status.childLock = parameter; break;
      case "setWindSpeed": status.fanSpeed = Number(parameter); break;
      case "start":
      case "startClean": status.workingStatus = "cleaning"; break;
      case "pause":
      case "stop": status.moving = false; status.workingStatus = "paused"; break;
      case "press": status.lastAction = "pressed"; break;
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
