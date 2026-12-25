import type { DeviceListResponseBody } from "./types";

export interface ApiReply {
  success: boolean;
  data?: { statusCode: number; message?: string; body: unknown };
  error?: string;
  status?: number;
  code?: number;
}

export function isDeviceList(value: unknown): value is DeviceListResponseBody {
  if (!value || typeof value !== "object") return false;
  const { deviceList, infraredRemoteList } = value as DeviceListResponseBody;
  return Array.isArray(deviceList) &&
    (infraredRemoteList === undefined || Array.isArray(infraredRemoteList)) &&
    [...deviceList, ...(infraredRemoteList ?? [])].every(
      item => item && typeof item.deviceId === "string" && item.deviceId.length > 0
    );
}
