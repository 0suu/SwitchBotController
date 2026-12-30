import { act, fireEvent, render, screen } from "@testing-library/react";
import { configureStore } from "@reduxjs/toolkit";
import { Provider } from "react-redux";
import { sessionChanged } from "../../store/session";
import devices from "../../store/slices/deviceSlice";
import scenes from "../../store/slices/sceneSlice";
import settings, { setLanguage } from "../../store/slices/settingsSlice";
import { DeviceControls } from "../DeviceControls";

// Exercise the real Redux thunk and API client up to the offline Electron bridge.
const send = window.switchBotBridge.sendCommand as jest.Mock;
beforeEach(() => {
  send.mockClear();
  (window.electronStore.get as jest.Mock).mockReset().mockResolvedValue(undefined);
});

async function show(deviceType: string, draft?: Record<string, unknown> | Promise<unknown>, language: "ja" | "en" = "ja") {
  const store = configureStore({ reducer: { devices, settings, scenes } });
  const device = { deviceId: deviceType, deviceName: "Test", deviceType, enableCloudService: true, hubDeviceId: "hub" };
  store.dispatch(sessionChanged({ deviceList: [device], infraredRemoteList: [] }));
  store.dispatch(setLanguage(language));
  (window.electronStore.get as jest.Mock).mockImplementation(async (key: string) =>
    key.endsWith(".dynamicControls") || key.endsWith(".humidifier") ? draft : undefined);
  await act(async () => {
    render(<Provider store={store}><DeviceControls device={device} showCustomCommands={false} /></Provider>);
  });
  expect(send).not.toHaveBeenCalled();
}

async function click(name: string) {
  await act(async () => { fireEvent.click(screen.getByRole("button", { name })); });
}

it("cannot send the default humidity target before a saved target is restored", async () => {
  let finish!: (value: unknown) => void;
  await show("Humidifier2", new Promise(resolve => { finish = resolve; }));
  expect(screen.getByRole("button", { name: "おまかせ" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "オフ" })).toBeEnabled();
  await click("おまかせ");
  await act(async () => finish({ targetHumidify: 55 }));
  expect(send).not.toHaveBeenCalled();
  await click("おまかせ");
  expect(send.mock.calls).toEqual([["Humidifier2", "setMode", { mode: 5, targetHumidify: 55 }, "command"]]);
});

it.each(["Smart Lock", "WoLockPro", "Smart Lock Pro Wifi", "Smart Lock Ultra", "Smart Lock Ultra Max", "Lock Lite"])(
  "does not mix up the three lock commands for %s", async type => {
    await show(type);
    await click("施錠");
    await click("解錠");
    await click("デッドボルト／ラッチを解除");
    expect(send.mock.calls).toEqual(["lock", "unlock", "deadbolt"].map(command => [type, command, "default", "command"]));
  }
);

it.each(["Relay Switch 1", "Relay Switch 1PM"])("sends each wall switch mode as a number on %s", async type => {
  await show(type, { setMode: "0" });
  await click("壁スイッチの方式");
  for (const name of [/エッジ/, /独立/, /モーメンタリー/]) {
    fireEvent.mouseDown(screen.getByRole("combobox"));
    fireEvent.click(screen.getByRole("option", { name }));
    await click("壁スイッチの方式");
  }
  expect(send.mock.calls).toEqual([0, 1, 2, 3].map(parameter => [type, "setMode", parameter, "command"]));
});

it("keeps the 2PM channel and mode together as a string", async () => {
  await show("Relay Switch 2PM");
  const input = screen.getByRole("textbox", { name: "壁スイッチの方式" });
  for (const value of ["3;1", "1;4", "2;3"]) {
    fireEvent.change(input, { target: { value } });
    await click("壁スイッチの方式");
  }
  expect(send.mock.calls).toEqual([["Relay Switch 2PM", "setMode", "2;3", "command"]]);
});

it.each([true, false])("restores the old KATA child-lock draft %s as an API string", async value => {
  await show("Kata Friends", { childLock: value });
  await click("チャイルドロック");
  expect(send.mock.calls).toEqual([["Kata Friends", "childLock", value ? "on" : "off", "command"]]);
});

it.each(["{", '{"effectId":26}', '{"effectId":null}', '{"effectId":"22"}', '{"effectId":4,"extra":true}', "not an effect"])(
  "does not send a fallback for an invalid light-effect draft %s", async setLightEffect => {
    await show("RGBICWW Strip Light", { setLightEffect });
    await click("光の効果");
    expect(send).not.toHaveBeenCalled();
    expect(screen.getByText("選択肢から選んでください。")).toBeInTheDocument();
  }
);

it.each(["ja", "en"] as const)("keeps slider captions free of missing units in %s", async language => {
  await show("Standing Fan", undefined, language);
  expect(screen.getByRole("slider", { name: language === "ja" ? "風量" : /speed/i })).toBeInTheDocument();
  expect(document.body.textContent).not.toMatch(/undefined|NaN/);
});

it("explains single-use passcodes and sends start and end times as seconds after confirmation", async () => {
  await show("Keypad Touch");
  const params = { name: "Guest", type: "disposable", password: "000123", startTime: 1900000000, endTime: 1900003600 };
  expect(screen.getByText(/一回のみ.*10桁.*秒/)).toBeInTheDocument();
  const input = screen.getByRole("textbox", { name: /暗証番号を登録/ });
  fireEvent.change(input, { target: { value: JSON.stringify(params) } });
  await click("暗証番号を登録");
  expect(send).not.toHaveBeenCalled();
  await click("確認");
  expect(send.mock.calls).toEqual([["Keypad Touch", "createKey", params, "command"]]);
});
