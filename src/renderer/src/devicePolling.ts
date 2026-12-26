import type { AnyDevice } from "../../api/types";
import { supportsDeviceStatus } from "./deviceDefinitions";

export const MAX_DAILY_API_REQUESTS = 10_000;
export const DEFAULT_POLL_INTERVAL_SECONDS = 60;
// The browser timer accepts a signed 32-bit delay in milliseconds.
export const MAX_POLL_INTERVAL_SECONDS = Math.floor(2_147_483_647 / 1000);

/** Keep roughly thirty percent of the official daily quota for user actions and list/scene requests. */
export const RECOMMENDED_DAILY_STATUS_BUDGET = 7_000;

export const isValidPollingInterval = (seconds: number): boolean =>
  Number.isInteger(seconds) && seconds >= 0 && seconds <= MAX_POLL_INTERVAL_SECONDS;

export const getPollTargets = (devices: AnyDevice[]): AnyDevice[] =>
  devices.filter((device) =>
    supportsDeviceStatus(device.deviceType, !!(device as any).isInfraredRemote) &&
    (device as any).enableCloudService !== false
  );

export const estimateDailyPollingRequests = (
  deviceCount: number,
  intervalSeconds: number,
  deviceListCalls = 0
): number => {
  if (!Number.isFinite(deviceCount) || deviceCount <= 0) return Math.max(0, Math.floor(deviceListCalls));
  if (!isValidPollingInterval(intervalSeconds) || intervalSeconds === 0) {
    return Math.max(0, Math.floor(deviceListCalls));
  }
  const pollsPerDay = Math.ceil(86_400 / intervalSeconds);
  return Math.ceil(deviceCount) * pollsPerDay + Math.max(0, Math.floor(deviceListCalls));
};

export const recommendPollingIntervalSeconds = (
  deviceCount: number,
  dailyBudget = RECOMMENDED_DAILY_STATUS_BUDGET
): number => {
  if (!Number.isFinite(deviceCount) || deviceCount <= 0) return 0;
  const safeBudget = Number.isFinite(dailyBudget) && dailyBudget > 0 ? dailyBudget : 1;
  return Math.max(DEFAULT_POLL_INTERVAL_SECONDS, Math.ceil((Math.ceil(deviceCount) * 86_400) / safeBudget));
};

export const getEffectivePollingIntervalSeconds = (configuredSeconds: number, deviceCount: number): number => {
  if (configuredSeconds === 0) return 0;
  if (!isValidPollingInterval(configuredSeconds)) return recommendPollingIntervalSeconds(deviceCount);
  return Math.max(configuredSeconds, recommendPollingIntervalSeconds(deviceCount));
};
