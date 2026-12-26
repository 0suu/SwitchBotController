import type { AnyDevice } from "../../../api/types";
import {
  estimateDailyPollingRequests,
  getEffectivePollingIntervalSeconds,
  getPollTargets,
  isValidPollingInterval,
  recommendPollingIntervalSeconds,
} from "../devicePolling";

const device = (deviceId: string, deviceType: string, enableCloudService = true): AnyDevice => ({
  deviceId,
  deviceName: deviceId,
  deviceType,
  enableCloudService,
  hubDeviceId: "hub-1",
});

describe("devicePolling", () => {
  it("validates polling interval boundaries and rejects timer overflow inputs", () => {
    expect(isValidPollingInterval(0)).toBe(true);
    expect(isValidPollingInterval(1)).toBe(true);
    expect(isValidPollingInterval(86_400)).toBe(true);
    expect(isValidPollingInterval(-1)).toBe(false);
    expect(isValidPollingInterval(86_401)).toBe(true);
    expect(isValidPollingInterval(2_147_483)).toBe(true);
    expect(isValidPollingInterval(2_147_484)).toBe(false);
    expect(isValidPollingInterval(1.5)).toBe(false);
    expect(isValidPollingInterval(Number.NaN)).toBe(false);
  });

  it("keeps the status polling estimate within the recommended daily budget", () => {
    expect(recommendPollingIntervalSeconds(0)).toBe(0);
    expect(recommendPollingIntervalSeconds(1)).toBe(60);
    expect(recommendPollingIntervalSeconds(7)).toBe(87);
    expect(recommendPollingIntervalSeconds(20)).toBe(247);
    expect(estimateDailyPollingRequests(7, 60)).toBe(10_080);
    expect(estimateDailyPollingRequests(7, 87)).toBeLessThanOrEqual(7_000);
    expect(estimateDailyPollingRequests(7, 87, 2)).toBeLessThanOrEqual(7_002);
  });

  it("uses 0 for initial or manual-only polling and raises short configured intervals", () => {
    expect(getEffectivePollingIntervalSeconds(0, 7)).toBe(0);
    expect(getEffectivePollingIntervalSeconds(60, 7)).toBe(87);
    expect(getEffectivePollingIntervalSeconds(120, 7)).toBe(120);
    expect(getEffectivePollingIntervalSeconds(2_147_484, 7)).toBe(87);
  });

  it("only includes cloud enabled devices that have an official status endpoint", () => {
    const devices: AnyDevice[] = [
      device("meter", "Meter"),
      device("old-meter", "Meter Pro CO2"),
      device("old-fan", "Fan"),
      device("new-type", "Meter Pro XL"),
      { ...device("ir-fan", "Fan"), isInfraredRemote: true },
      device("old-disabled", "Meter Plus", false),
      device("indoor-camera", "Indoor Cam"),
      device("camera", "Pan/Tilt Cam 2K"),
      device("disabled", "Meter", false),
      { ...device("remote", "Air Conditioner"), isInfraredRemote: true },
    ];

    expect(getPollTargets(devices).map((item) => item.deviceId)).toEqual(["meter", "old-meter", "old-fan"]);
  });
});
