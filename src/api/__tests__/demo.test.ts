import { findDeviceDefinition } from "../../renderer/src/deviceDefinitions";
import { mockSwitchBotBridge as demo } from "../mockSwitchBotBridge";
import { createMockElectronStore } from "../../renderer/src/mock/mockElectronStore";

async function status(id: string) {
  return (await demo.getDeviceStatus(id)).data?.body;
}

it("applies light, relay, lock and blind operations in the Web preview", async () => {
  const light = "mock-ceilingLight";
  await demo.sendCommand(light, "turnOff");
  expect((await status(light))?.power).toBe("off");
  await demo.sendCommand(light, "setBrightness", 72);
  expect(await status(light)).toMatchObject({ power: "on", brightness: 72 });
  await demo.sendCommand("mock-relaySwitchDual", "turnOn", "1");
  await demo.sendCommand("mock-relaySwitchDual", "turnOff", "2");
  expect(await status("mock-relaySwitchDual")).toMatchObject({ switch1Status: 1, switch2Status: 0 });
  await demo.sendCommand("mock-lock", "unlock");
  expect((await status("mock-lock"))?.lockState).toBe("unlocked");
  await demo.sendCommand("mock-blindTilt", "setPosition", "down;30");
  expect(await status("mock-blindTilt")).toMatchObject({ slidePosition: 30, direction: "down" });
  expect((await demo.sendCommand("missing", "turnOn")).success).toBe(false);
  expect((await demo.sendCommand("mock-meter", "turnOn")).success).toBe(false);
});

it("retains preferences after reload and respects edits when persistence fails", async () => {
  const first = createMockElectronStore();
  await first.set("language", "ja");
  await first.set("pollingIntervalSeconds", 300);
  const second = createMockElectronStore();
  expect(await second.getAll()).toMatchObject({ language: "ja", pollingIntervalSeconds: 300 });
  const spy = jest.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => { throw new Error("quota"); });
  expect((await second.set("language", "en")).success).toBe(false);
  expect(await second.get("language")).toBe("en");
  spy.mockRestore();
});

it("uses an exact alias for each demo card and keeps hidden models out of the list", async () => {
  const { deviceList } = (await demo.getDevices()).data.body;
  for (const device of deviceList) {
    const definition = findDeviceDefinition(device.deviceType);
    expect(definition).toBeDefined();
    expect(definition?.hide).not.toBe(true);
    expect(definition?.legacyOnly).not.toBe(true);
    expect(device.deviceId).toBe("mock-" + definition?.key);
    const sample = await status(device.deviceId);
    for (const field of definition?.statusFields ?? []) {
      const text = field.formatter?.(sample?.[field.key], sample);
      expect(text).not.toEqual(expect.stringMatching(/NaN|undefined/));
    }
  }
});

it("reflects the local model's status names, units and switch polarity", async () => {
  await demo.sendCommand("mock-bot", "turnOff");
  expect(await status("mock-bot")).toMatchObject({ battery: 88, power: "off", deviceMode: "switchMode" });
  await demo.sendCommand("mock-garageDoor", "turnOn");
  expect((await status("mock-garageDoor"))?.doorStatus).toBe(0);
  await demo.sendCommand("mock-relaySwitchDual", "setPosition", 25);
  expect((await status("mock-relaySwitchDual"))?.position).toBe(25);
  await demo.sendCommand("mock-plugMiniEu", "turnOn");
  expect((await status("mock-plugMiniEu"))?.power).toBeGreaterThan(0);
  await demo.sendCommand("mock-rgbicwwCeilingLight", "setMainLightColorTemp", 3000);
  expect((await status("mock-rgbicwwCeilingLight"))?.mainLightColorTemp).toBe(3000);
  expect((await demo.sendCommand("mock-blindTilt", "setPosition", "up;21")).success).toBe(false);
  expect((await demo.sendCommand("mock-blindTilt", "setPosition", "down; 20")).success).toBe(true);
});
