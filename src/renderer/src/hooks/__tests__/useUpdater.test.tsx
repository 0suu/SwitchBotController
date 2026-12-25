import { act, renderHook } from "@testing-library/react";
import { createUpdates } from "../../../../main/updates";
import { useUpdater } from "../useUpdater";
import type { UpdateState } from "../../../../api/updateState";

it("keeps a newer event ahead of an older snapshot and cleans up on unmount", async () => {
  let finish!: (state: UpdateState) => void;
  let notify!: (state: UpdateState) => void;
  const unsubscribe = jest.fn();
  const original = window.autoUpdater;
  window.autoUpdater = {
    onState(cb) { notify = cb; return unsubscribe; },
    getState: () => new Promise(resolve => { finish = resolve; }),
    checkForUpdates: async () => false,
    installUpdate: async () => false,
    openDownloads: async () => {},
  };
  try {
    const view = renderHook(useUpdater);
    await act(async () => {
      notify({ phase: "ready", version: "2" });
      finish({ phase: "idle" });
    });
    expect(view.result.current.state.phase).toBe("ready");
    await act(async () => { await view.result.current.run(window.autoUpdater.installUpdate); });
    expect(view.result.current.state).toEqual({ phase: "ready", version: "2" });
    view.unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  } finally {
    window.autoUpdater = original;
  }
});

it("ignores duplicate checks and installs, but reports updater and IPC errors", async () => {
  let notify!: (state: UpdateState) => void;
  const main = createUpdates("automatic", state => notify(state));
  const install = jest.fn();
  const original = window.autoUpdater;
  window.autoUpdater = {
    onState(cb) { notify = cb; return jest.fn(); },
    getState: async () => main.state(),
    checkForUpdates: async () => main.canCheck(),
    installUpdate: async () => main.install(install),
    openDownloads: async () => { throw new Error("IPC unavailable"); },
  };
  try {
    const { result } = renderHook(useUpdater);
    await act(async () => {
      main.checking();
      await result.current.run(window.autoUpdater.checkForUpdates);
    });
    expect(result.current.state.phase).toBe("checking");

    await act(async () => {
      main.available("2");
      main.downloaded("2");
      await result.current.run(window.autoUpdater.installUpdate);
      await result.current.run(window.autoUpdater.installUpdate);
    });
    expect(install).toHaveBeenCalledTimes(1);
    expect(result.current.state).toEqual({ phase: "installing", version: "2" });

    act(() => main.error());
    expect(result.current.state.phase).toBe("error");
    act(() => main.noUpdate());
    expect(result.current.state.phase).toBe("current");
    await act(async () => { await result.current.run(window.autoUpdater.openDownloads); });
    expect(result.current.state.phase).toBe("error");
  } finally {
    window.autoUpdater = original;
  }
});
