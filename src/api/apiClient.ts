import type {
  DeviceListResponseBody, DeviceStatusResponseBody, SceneListResponseBody, SceneExecuteResponseBody
} from "./types";
import { isDeviceList, type ApiReply } from "./responses";

export interface CommandRequestBody {
  commandType: "command" | "customize";
  command: string; // e.g., "turnOn", "turnOff", "setBrightness", "setPosition"
  parameter?: any;  // e.g., "default", 100, "0,0,255"
}

export interface CommandResponseBody {
  statusCode: number;
  message: string;
  body: any; // The structure of body can vary
}

export class SwitchBotError extends Error {
  constructor(message: string, readonly status?: number, readonly code?: number) {
    super(message);
  }
}

function unwrap(reply: ApiReply) {
  if (!reply.success || !reply.data) {
    throw new SwitchBotError(reply.error || "SwitchBot request failed", reply.status, reply.code);
  }
  const { statusCode, message } = reply.data;
  if (statusCode !== 100) throw new SwitchBotError(message || "SwitchBot request failed", reply.status, statusCode);
  return reply.data;
}

export function deviceListFrom(reply: ApiReply): DeviceListResponseBody {
  const { body } = unwrap(reply);
  if (!isDeviceList(body)) throw new SwitchBotError("Invalid device list");
  return { deviceList: body.deviceList, infraredRemoteList: body.infraredRemoteList ?? [] };
}

// Both preload and the Web demo provide the same bridge. No saved secrets live in Redux.
export class SwitchBotAPI {
  async getDevices() {
    return deviceListFrom(await window.switchBotBridge.getDevices());
  }

  async getDeviceStatus(deviceId: string): Promise<DeviceStatusResponseBody> {
    const { body } = unwrap(await window.switchBotBridge.getDeviceStatus(deviceId));
    if (!body || typeof body !== "object" || Array.isArray(body) ||
      ("deviceId" in body && body.deviceId !== deviceId)) {
      throw new SwitchBotError("Invalid device status");
    }
    return body as DeviceStatusResponseBody;
  }

  async sendCommand(deviceId: string, command: string, parameter: unknown = "default",
    commandType: CommandRequestBody["commandType"] = "command"): Promise<CommandResponseBody> {
    const result = unwrap(await window.switchBotBridge.sendCommand(deviceId, command, parameter, commandType));
    return { ...result, message: result.message ?? "" };
  }

  async getScenes(): Promise<SceneListResponseBody> {
    const { body } = unwrap(await window.switchBotBridge.getScenes());
    if (!Array.isArray(body) || !body.every(scene => typeof scene?.sceneId === "string")) {
      throw new SwitchBotError("Invalid scene list");
    }
    return body;
  }

  async executeScene(sceneId: string): Promise<SceneExecuteResponseBody> {
    unwrap(await window.switchBotBridge.executeScene(sceneId));
    return {};
  }
}

export const switchBotApi = new SwitchBotAPI();
