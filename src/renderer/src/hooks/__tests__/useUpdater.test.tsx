import { act, renderHook } from "@testing-library/react";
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
    expect(view.result.current.state.phase).toBe("error");
    view.unmount();
    expect(unsubscribe).toHaveBeenCalledTimes(1);
  } finally {
    window.autoUpdater = original;
  }
});
