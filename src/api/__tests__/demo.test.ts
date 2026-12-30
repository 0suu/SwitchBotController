import { findDeviceDefinition } from "../../renderer/src/deviceDefinitions";
import { mockSwitchBotBridge as demo } from "../mockSwitchBotBridge";
import { createMockElectronStore } from "../../renderer/src/mock/mockElectronStore";

async function status(id: string) {
  return (await demo.getDeviceStatus(id)).data?.body;
}

it("derives RGBICWW Ceiling Light power from both individual light states", async () => {
  const id = "mock-rgbicwwCeilingLight";
  expect(await status(id)).toMatchObject({
    power: "partial",
    mainLightPower: "on",
    colorLightPower: "off",
  });

  await demo.sendCommand(id, "turnOnMainLight");
  expect(await status(id)).toMatchObject({ power: "partial", mainLightPower: "on", colorLightPower: "off" });
  await demo.sendCommand(id, "turnOnColorLight");
  expect(await status(id)).toMatchObject({ power: "on", mainLightPower: "on", colorLightPower: "on" });
  await demo.sendCommand(id, "turnOffMainLight");
  expect(await status(id)).toMatchObject({ power: "partial", mainLightPower: "off", colorLightPower: "on" });
  await demo.sendCommand(id, "turnOff");
  expect(await status(id)).toMatchObject({ power: "off", mainLightPower: "off", colorLightPower: "off" });
  await demo.sendCommand(id, "turnOn");
  expect(await status(id)).toMatchObject({ power: "on", mainLightPower: "on", colorLightPower: "on" });
  await demo.sendCommand(id, "toggle");
  expect(await status(id)).toMatchObject({ power: "off", mainLightPower: "off", colorLightPower: "off" });
});

it("rejects self-clean values outside each model enum without changing task state", async () => {
  const s10s20 = findDeviceDefinition("Robot Vacuum Cleaner S10");
  expect(findDeviceDefinition("Robot Vacuum Cleaner S20")?.commands?.find(item => item.command === "selfClean")?.parameter)
    .toEqual(s10s20?.commands?.find(item => item.command === "selfClean")?.parameter);
  const s10Id = "mock-vacuumS10S20";
  await demo.sendCommand(s10Id, "selfClean", 2);
  const s10Before = await status(s10Id);
  for (const value of [4, 0, 5, "4"]) {
    expect((await demo.sendCommand(s10Id, "selfClean", value)).success).toBe(false);
    expect(await status(s10Id)).toEqual(s10Before);
  }

  const s30Id = "mock-vacuumS30";
  await demo.sendCommand(s30Id, "selfClean", 2);
  const s30Before = await status(s30Id);
  for (const value of [0, 5, "4"]) {
    expect((await demo.sendCommand(s30Id, "selfClean", value)).success).toBe(false);
    expect(await status(s30Id)).toEqual(s30Before);
  }
  expect((await demo.sendCommand(s30Id, "selfClean", 4)).success).toBe(true);
  expect((await status(s30Id))?.taskType).toBe("collectDust");
  await demo.sendCommand(s30Id, "selfClean", 3);
  expect((await status(s30Id))?.taskType).toBe("collectDust");
  await demo.sendCommand(s30Id, "selfClean", 2);
  await demo.sendCommand(s30Id, "selfClean", 3);
  expect((await status(s30Id))?.taskType).toBe("standBy");
});

it("simulates WeatherStation custom quote and page commands, including empty page deletion", async () => {
  const id = "mock-weatherStation";
  const beforeQuote = await status(id);
  expect((await demo.sendCommand(id, "customQuote", "")).success).toBe(false);
  expect(await status(id)).toEqual(beforeQuote);
  expect((await demo.sendCommand(id, "customQuote", "Today's quote")).success).toBe(true);
  expect(await status(id)).toEqual(beforeQuote);
  const beforeInvalidReset = await status(id);
  expect((await demo.sendCommand(id, "cancelCustom", "unexpected")).success).toBe(false);
  expect(await status(id)).toEqual(beforeInvalidReset);
  expect((await demo.sendCommand(id, "cancelCustom", "default")).success).toBe(true);
  expect((await status(id))?.hasCustomQuote).toBeUndefined();

  expect((await demo.sendCommand(id, "customPage", "Hello, weather!")).success).toBe(true);
  expect(await status(id)).toEqual(beforeQuote);
  expect((await demo.sendCommand(id, "customPage", "日".repeat(100))).success).toBe(true);
  const beforeInvalidPage = await status(id);
  expect((await demo.sendCommand(id, "customPage", "two\nlines")).success).toBe(false);
  expect((await demo.sendCommand(id, "customPage", "A\u2028B")).success).toBe(false);
  expect((await demo.sendCommand(id, "customPage", "A\u2029B")).success).toBe(false);
  expect((await demo.sendCommand(id, "customPage", "x".repeat(301))).success).toBe(false);
  expect((await demo.sendCommand(id, "customPage", "日".repeat(101))).success).toBe(false);
  expect(await status(id)).toEqual(beforeInvalidPage);
  expect((await demo.sendCommand(id, "customPage", "")).success).toBe(true);
  expect((await status(id))?.hasCustomPage).toBeUndefined();
});

it("validates relay modes and air-purifier child locks from their device definitions", async () => {
  const relayId = "mock-relaySwitchDual";
  const relayBefore = await status(relayId);
  expect((await demo.sendCommand(relayId, "setMode", "3;1")).success).toBe(false);
  expect(await status(relayId)).toEqual(relayBefore);

  const purifierId = "mock-airPurifier";
  const purifierBefore = await status(purifierId);
  expect((await demo.sendCommand(purifierId, "setChildLock", 2)).success).toBe(false);
  expect(await status(purifierId)).toEqual(purifierBefore);
});

it("simulates lighting effects with an object parameter and rejects malformed IDs", async () => {
  const id = "mock-rgbicwwStripLight";
  expect((await demo.sendCommand(id, "setLightEffect", { effectId: 22 })).success).toBe(true);
  expect((await status(id))?.lightEffect).toBeUndefined();
  const beforeInvalidEffect = await status(id);
  for (const parameter of [{ effectId: 26 }, { effectId: "22" }, 22, { effectId: 4, extra: true }]) {
    expect((await demo.sendCommand(id, "setLightEffect", parameter)).success).toBe(false);
    expect(await status(id)).toEqual(beforeInvalidEffect);
  }
});

it("simulates all KATA feature switches, mode and return-home status", async () => {
  const id = "mock-kataFriends";
  for (const command of ["childLock", "pictureTaking", "snapshots", "talk"]) {
    expect((await demo.sendCommand(id, command, "on")).success).toBe(true);
    const beforeInvalid = await status(id);
    expect(beforeInvalid?.[command]).toBe(command === "childLock" ? "on" : undefined);
    expect((await demo.sendCommand(id, command, true)).success).toBe(false);
    expect(await status(id)).toEqual(beforeInvalid);
  }
  expect((await demo.sendCommand(id, "mode", "Sleep")).success).toBe(true);
  expect((await status(id))?.mode).toBe("Sleep");
  expect((await demo.sendCommand(id, "mode", "sleep")).success).toBe(false);
  expect((await status(id))?.mode).toBe("Sleep");
  const beforeInvalidReturn = await status(id);
  expect((await demo.sendCommand(id, "backHome", "unexpected")).success).toBe(false);
  expect(await status(id)).toEqual(beforeInvalidReturn);
  expect((await demo.sendCommand(id, "backHome", "default")).success).toBe(true);
  expect((await status(id))?.status).toBe("Returning");
});

it("tracks thermostat off mode, rejects invalid modes and restores the last selected setting", async () => {
  const id = "mock-smartRadiator";
  expect((await demo.sendCommand(id, "setMode", 0)).success).toBe(true);
  for (const value of [6, -1, "3"]) {
    expect((await demo.sendCommand(id, "setMode", value)).success).toBe(false);
    expect((await status(id))?.mode).toBe(0);
  }
  await demo.sendCommand(id, "turnOff");
  expect((await status(id))?.mode).toBe(2);
  await demo.sendCommand(id, "turnOn");
  expect((await status(id))?.mode).toBe(0);
  await demo.sendCommand(id, "setMode", 1);
});

it("simulates AI Art Frame uploads and deletion with documented parameters", async () => {
  const id = "mock-aiArtFrame";
  expect((await demo.sendCommand(id, "uploadImage", { imageUrl: "https://example.com/frame.jpg" })).success).toBe(true);
  expect((await status(id))?.imageUrl).toBe("Mock uploaded image");
  const beforeInvalidUpload = await status(id);
  for (const value of [{ imageBase64: "!" }, { imageUrl: "invalid" }, { imageUrl: "file:///example" }]) {
    expect((await demo.sendCommand(id, "uploadImage", value)).success).toBe(false);
    expect(await status(id)).toEqual(beforeInvalidUpload);
  }
  expect((await demo.sendCommand(id, "uploadImage", {
    imageUrl: "https://example.com/frame.jpg",
    imageBase64: "data:image/jpeg;base64,AA==",
  })).success).toBe(false);
  expect(await status(id)).toEqual(beforeInvalidUpload);
  expect((await demo.sendCommand(id, "uploadImage", {
    imageBase64: "data:image/jpeg;base64,AA==",
  })).success).toBe(true);
  expect((await status(id))?.imageUrl).toBe("Mock uploaded image");
  expect((await demo.sendCommand(id, "deleteImage", "newest")).success).toBe(true);
  expect((await status(id))?.imageUrl).toBe("Mock uploaded image");
  const beforeInvalidDelete = await status(id);
  expect((await demo.sendCommand(id, "deleteImage", "unknown")).success).toBe(false);
  expect(await status(id)).toEqual(beforeInvalidDelete);

  const secondId = "mock-aiArtFrame2";
  expect((await demo.sendCommand(secondId, "next")).success).toBe(true);
  expect((await status(secondId))?.imageUrl).toBe("Mock image 2");
  expect((await demo.sendCommand(secondId, "previous")).success).toBe(true);
  expect((await status(secondId))?.imageUrl).toBe("Mock image 1");
});

it.each([
  ["mock-bot", "press", "default"],
  ["mock-relaySwitchSingle", "setMode", 1],
  ["mock-relaySwitchSinglePm", "setMode", 0],
  ["mock-relaySwitchDual", "setMode", "2;3"],
  ["mock-humidifier", "setMode", "auto"],
  ["mock-smartRadiator", "turnOff", "default"],
  ["mock-plugMiniUs", "turnOn", "default"],
] as const)("does not expose internal keys after %s %s", async (id, command, value) => {
  const before = await status(id);
  expect((await demo.sendCommand(id, command, value)).success).toBe(true);
  const expectedKeys = id === "mock-humidifier" && command === "setMode"
    ? Object.keys(before!).filter(key => key !== "nebulizationEfficiency")
    : Object.keys(before!);
  expect(Object.keys((await status(id))!)).toEqual(expectedKeys);
});

it("applies light, relay, lock and blind operations in the Web preview", async () => {
  const light = "mock-ceilingLight";
  await demo.sendCommand(light, "turnOff");
  expect((await status(light))?.power).toBe("off");
  await demo.sendCommand(light, "setBrightness", 72);
  expect(await status(light)).toMatchObject({ power: "on", brightness: 72 });
  await demo.sendCommand("mock-relaySwitchDual", "turnOn", "1");
  await demo.sendCommand("mock-relaySwitchDual", "turnOff", "2");
  expect(await status("mock-relaySwitchDual")).toMatchObject({
    switch1Status: 1, switch1Power: 13.2, switch1ElectricCurrent: 120, switch1Voltage: 110,
    switch2Status: 0, switch2Power: 0, switch2ElectricCurrent: 0,
  });
  await demo.sendCommand("mock-relaySwitchDual", "toggle", "2");
  expect(await status("mock-relaySwitchDual")).toMatchObject({ switch1Power: 13.2, switch2Power: 13.2 });
  await demo.sendCommand("mock-lock", "unlock");
  expect((await status("mock-lock"))?.lockState).toBe("unlocked");
  await demo.sendCommand("mock-lock", "lock");
  expect((await status("mock-lock"))?.lockState).toBe("locked");
  await demo.sendCommand("mock-lock", "deadbolt");
  expect((await status("mock-lock"))?.lockState).toBe("unlocked");
  await demo.sendCommand("mock-blindTilt", "setPosition", "down;30");
  expect(await status("mock-blindTilt")).toMatchObject({ slidePosition: 30, direction: "down" });
  expect((await demo.sendCommand("missing", "turnOn")).success).toBe(false);
  expect((await demo.sendCommand("mock-meter", "turnOn")).success).toBe(false);
});

it("reflects humidifier refill, dust collection and KATA controls using the documented status codes", async () => {
  await demo.sendCommand("mock-vacuumS10S20", "addWaterForHumi", "default");
  expect((await status("mock-vacuumS10S20"))?.taskType).toBe("fillWaterForHumi");
  await demo.sendCommand("mock-vacuumS30", "selfClean", 4);
  expect((await status("mock-vacuumS30"))?.taskType).toBe("collectDust");
  await demo.sendCommand("mock-kataFriends", "mode", "Standby");
  await demo.sendCommand("mock-kataFriends", "childLock", "on");
  expect(await status("mock-kataFriends")).toMatchObject({ mode: "Standby", childLock: "on" });
});

it.each(["mock-vacuumS30", "mock-vacuumS10S20"])("updates both vacuum state and task after changing activities on %s", async id => {
  if (id === "mock-vacuumS30") await demo.sendCommand(id, "selfClean", 4);
  else await demo.sendCommand(id, "addWaterForHumi", "default");
  const param = { fanLevel: 4, waterLevel: 1, times: 2 };
  const before = await status(id);
  expect((await demo.sendCommand(id, "changeParam", { ...param, times: 0 })).success).toBe(false);
  expect(await status(id)).toEqual(before);
  expect((await demo.sendCommand(id, "changeParam", param)).success).toBe(true);
  expect((await demo.sendCommand(id, "startClean", { action: "sweep", param })).success).toBe(true);
  expect(await status(id)).toMatchObject({ workingStatus: "Clearing", taskType: "cleanAll" });
  await demo.sendCommand(id, "pause");
  expect(await status(id)).toMatchObject({ workingStatus: "Paused", taskType: "standBy" });
  await demo.sendCommand(id, "dock");
  expect(await status(id)).toMatchObject({ workingStatus: "GotoChargeBase", taskType: "backToCharge" });
});

it.each([
  ["mock-smartRadiator", "setManualModeTemperature", 22, 36],
  ["mock-vacuumBasic", "PowLevel", 0, 4],
  ["mock-vacuumS30", "setVolume", 100, -1],
] as const)("checks the range for %s %s", async (device, command, valid, invalid) => {
  expect((await demo.sendCommand(device, command, valid)).success).toBe(true);
  expect((await demo.sendCommand(device, command, invalid)).success).toBe(false);
  expect((await demo.sendCommand(device, command, String(valid))).success).toBe(false);
});

it("simulates keypad and motion detection commands without returning entered information", async () => {
  const id = "mock-keypad";
  const before = await status(id);
  const key = { type: "permanent", name: "Guest", password: "000123" };
  expect((await demo.sendCommand(id, "createKey", key)).success).toBe(true);
  expect((await demo.sendCommand(id, "createKey", {})).success).toBe(false);
  expect((await demo.sendCommand(id, "deleteKey", { id: 1 })).success).toBe(true);
  expect(await status(id)).toEqual(before);
  for (const command of ["enableMotionDetection", "disableMotionDetection"]) {
    expect((await demo.sendCommand("mock-videoDoorbell", command, "default")).success).toBe(true);
  }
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

it("rereads saved settings across tabs and surfaces a transient draft read failure", async () => {
  const first = createMockElectronStore();
  const second = createMockElectronStore();
  const key = "confirmOnOffPressActions.bot";
  await first.set(key, false);
  await second.set(key, true);
  await expect(first.get(key)).resolves.toBe(true);
  const read = jest.spyOn(Storage.prototype, "getItem").mockImplementationOnce(() => {
    throw new DOMException("Transient error", "SecurityError");
  });
  try {
    await expect(first.get("deviceControlDrafts.lamp.light")).rejects.toMatchObject({ name: "SecurityError" });
  } finally {
    read.mockRestore();
    await first.delete(key);
  }
});

it("keeps demo drafts in memory when site storage is blocked, without disabling confirmations", async () => {
  const store = createMockElectronStore();
  const key = "deviceControlDrafts.lamp.light";
  const blocked = jest.spyOn(window, "localStorage", "get").mockImplementation(() => {
    throw new DOMException("Storage is blocked", "SecurityError");
  });
  try {
    await expect(store.get(key)).resolves.toBeUndefined();
    await expect(store.get("confirmOnOffPressActions.bot")).rejects.toMatchObject({ name: "SecurityError" });
    expect(await store.set(key, { brightness: 47 })).toMatchObject({ success: false, memoryOnly: true });
    await expect(store.get(key)).resolves.toEqual({ brightness: 47 });
    expect(await store.getAll()).toEqual({ [key]: { brightness: 47 } });
  } finally {
    blocked.mockRestore();
  }
});

it("omits a locally deleted key from getAll when browser removal fails", async () => {
  const key = "failed-delete-test";
  const storageKey = `mock-electron-store:${key}`;
  window.localStorage.setItem(storageKey, JSON.stringify("persisted value"));
  const store = createMockElectronStore();
  const spy = jest.spyOn(Storage.prototype, "removeItem").mockImplementationOnce(() => { throw new Error("blocked"); });
  try {
    expect((await store.delete(key)).success).toBe(false);
    expect(await store.get(key)).toBeUndefined();
    expect(await store.getAll()).not.toHaveProperty(key);
  } finally {
    spy.mockRestore();
    window.localStorage.removeItem(storageKey);
  }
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
  await demo.sendCommand("mock-rgbicwwCeilingLight", "setMainLightColorTemp", 3000);
  expect((await status("mock-rgbicwwCeilingLight"))?.mainLightColorTemp).toBe(3000);
  expect((await demo.sendCommand("mock-blindTilt", "setPosition", "up;21")).success).toBe(false);
  expect((await demo.sendCommand("mock-blindTilt", "setPosition", "down; 20")).success).toBe(true);
});

it.each([
  ["mock-plugMiniJp", "weight"], ["mock-plugMiniUs", "weight"],
  ["mock-outdoorPlug", "power"], ["mock-plugMiniEu", "power"],
  ["mock-plugMiniIt", "power"], ["mock-relaySwitchSinglePm", "power"],
])("keeps the watts and current in sync with %s", async (id, field) => {
  const original = await status(id);
  if (field === "power") expect(original).toMatchObject({ switchStatus: 0, power: 0, electricCurrent: 0 });
  for (const [command, enabled] of [["turnOn", true], ["turnOff", false], ["toggle", true], ["toggle", false]] as const) {
    expect((await demo.sendCommand(id, command)).success).toBe(true);
    const reading = await status(id);
    expect(reading?.[field]).toBe(enabled ? (field === "weight" ? 38 : 13.2) : 0);
    expect(reading?.electricCurrent).toBe(enabled ? (field === "weight" ? 380 : 120) : 0);
    expect(reading?.[field]).toBeLessThanOrEqual(Number(reading?.voltage) * Number(reading?.electricCurrent) / 1000);
    expect(reading?.electricityOfDay).toBe(original?.electricityOfDay);
    expect(reading?.usedElectricity).toBe(original?.usedElectricity);
    if (field === "power") expect(reading?.switchStatus).toBe(Number(enabled));
    else if (id === "mock-plugMiniUs") expect(reading).not.toHaveProperty("power");
    else expect(reading?.power).toBe(enabled ? "on" : "off");
  }
});

it("validates both mode and target humidity before changing the demo humidifier", async () => {
  const id = "mock-evaporativeHumidifier";
  for (const parameter of [{ mode: 1, targetHumidify: 0 }, { mode: 8, targetHumidify: 100 }]) {
    expect((await demo.sendCommand(id, "setMode", parameter)).success).toBe(true);
  }
  for (const parameter of [5, { mode: 0, targetHumidify: 50 }, { mode: 2, targetHumidify: 101 }, { mode: 3 }]) {
    expect((await demo.sendCommand(id, "setMode", parameter)).success).toBe(false);
    expect((await status(id))?.mode).toBe(8);
  }
});

it("updates the original humidifier's output and auto mode in the demo", async () => {
  const id = "mock-humidifier";
  for (const output of [0, 50, 100]) {
    expect((await demo.sendCommand(id, "setMode", output)).success).toBe(true);
    expect(await status(id)).toMatchObject({ auto: false, nebulizationEfficiency: output });
  }
  for (const preset of ["auto", "101", "102", "103"]) {
    expect((await demo.sendCommand(id, "setMode", preset)).success).toBe(true);
    const reading = await status(id);
    expect(reading?.auto).toBe(preset === "auto");
    expect(reading).not.toHaveProperty("nebulizationEfficiency");
  }
  for (const invalidOutput of [-1, 101, 0.5, 50.5, 100.1, "50", "104"]) {
    const before = await status(id);
    expect((await demo.sendCommand(id, "setMode", invalidOutput)).success).toBe(false);
    expect(await status(id)).toEqual(before);
  }
});

it("keeps unregionalized Plug Mini out of the demo and regional current fields", async () => {
  const { deviceList } = (await demo.getDevices()).data.body;
  expect(deviceList.some(device => device.deviceId === "mock-plugMini")).toBe(false);
  for (const id of ["mock-plugMiniEu", "mock-plugMiniIt", "mock-plugMiniJp", "mock-plugMiniUs"]) {
    expect(await status(id)).toHaveProperty("electricCurrent");
  }
});
