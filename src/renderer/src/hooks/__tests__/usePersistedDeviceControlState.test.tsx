import { useLayoutEffect, useState } from "react";
import { act, fireEvent, render, renderHook } from "@testing-library/react";
import { usePersistedDeviceControlState } from "../usePersistedDeviceControlState";

const flushMicrotasks = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

describe("usePersistedDeviceControlState", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    (window.electronStore.get as jest.Mock).mockReset();
    (window.electronStore.set as jest.Mock).mockReset();
    (window.electronStore.get as jest.Mock).mockResolvedValue(undefined);
    (window.electronStore.set as jest.Mock).mockResolvedValue({ success: true });
  });

  it("uses the edited color on the very first commit when switching screens in one render", async () => {
    const commits: string[] = [];
    function Panel({ detail, open }: { detail: boolean; open: () => void }) {
      const [draft, edit] = usePersistedDeviceControlState("first-frame", "light", { color: "#ffffff" });
      useLayoutEffect(() => {
        if (detail) commits.push(draft.color);
      }, [detail, draft.color]);
      return <button onClick={() => { edit({ color: "#12ef34" }); open(); }}>{draft.color}</button>;
    }

    function Page() {
      const [detail, setDetail] = useState(false);
      return <Panel key={detail ? "detail" : "list"} detail={detail} open={() => setDetail(true)} />;
    }

    const page = render(<Page />);
    await act(flushMicrotasks);
    fireEvent.click(page.getByRole("button"));
    await act(flushMicrotasks);
    expect(commits).toEqual(["#12ef34"]);
  });

  it("keeps a restored color when returning to the list during the first brightness write", async () => {
    let finishRead!: (value: unknown) => void;
    let finishWrite!: (value: { success: boolean }) => void;
    (window.electronStore.get as jest.Mock).mockImplementationOnce(() => new Promise(resolve => { finishRead = resolve; }));
    (window.electronStore.set as jest.Mock).mockImplementationOnce(() => new Promise(resolve => { finishWrite = resolve; }));
    const commits: string[] = [];
    function Panel({ returning = false }: { returning?: boolean }) {
      const [draft, edit] = usePersistedDeviceControlState("initial-brightness", "light", { color: "#ffffff", brightness: 80 });
      useLayoutEffect(() => {
        if (returning) commits.push(draft.color);
      }, [returning, draft.color]);
      return <button onClick={() => edit(previous => ({ ...previous, brightness: 42 }))}>{draft.color}</button>;
    }

    const page = render(<Panel key="list" />);
    fireEvent.click(page.getByRole("button"));
    page.rerender(<Panel key="detail" />);
    await act(async () => { finishRead({ color: "#ff0000", brightness: 60 }); });
    expect(page.getByText("#ff0000")).toBeInTheDocument();
    page.rerender(<Panel key="list" returning />);
    await act(async () => { finishWrite({ success: true }); });
    expect(commits).toEqual(["#ff0000"]);
    expect(window.electronStore.set).toHaveBeenCalledTimes(1);
    expect(window.electronStore.set).toHaveBeenCalledWith(
      "deviceControlDrafts.initial-brightness.light", { color: "#ff0000", brightness: 42 }
    );
  });

  it("saves the same color selected again after its previous write failed", async () => {
    const color = { color: "#123456" };
    const panel = renderHook(() => usePersistedDeviceControlState("reselect", "light", { color: "#ffffff" }));
    await act(flushMicrotasks);
    let fail!: (reply: { success: false }) => void;
    (window.electronStore.set as jest.Mock).mockImplementationOnce(() =>
      new Promise(resolve => { fail = resolve; })
    );
    act(() => panel.result.current[1](color));
    await act(() => jest.advanceTimersByTimeAsync(250));
    act(() => panel.result.current[1]({ color: "#654321" }));
    await act(async () => { fail({ success: false }); });
    act(() => panel.result.current[1](color));
    panel.unmount();
    await act(flushMicrotasks);
    expect((window.electronStore.set as jest.Mock).mock.calls.map(([, value]) => value)).toEqual([color, color]);
  });

  it("retains previews independently across two devices until their reads finish", async () => {
    const useDraft = (id: string) => usePersistedDeviceControlState(id, "light", { color: "#ffffff" });
    const a = renderHook(() => useDraft("preview-a"));
    const b = renderHook(() => useDraft("preview-b"));
    await act(flushMicrotasks);
    act(() => a.result.current[1]({ color: "#123456" }));
    act(() => b.result.current[1]({ color: "#654321" }));
    await act(() => jest.advanceTimersByTimeAsync(250));
    a.unmount();
    b.unmount();
    (window.electronStore.get as jest.Mock).mockImplementation(() => new Promise(() => {}));
    expect(renderHook(() => useDraft("preview-a")).result.current[0].color).toBe("#123456");
    expect(renderHook(() => useDraft("preview-b")).result.current[0].color).toBe("#654321");
  });

  it("does not retry a superseded edit after the first screen finishes reading", async () => {
    let finish!: (value: unknown) => void;
    (window.electronStore.get as jest.Mock).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    (window.electronStore.set as jest.Mock).mockResolvedValueOnce({ success: false });
    const useDraft = () => usePersistedDeviceControlState("slow-edit", "light", { color: "#ffffff" });
    const first = renderHook(useDraft);
    act(() => first.result.current[1]({ color: "#123456" }));
    first.unmount();
    const second = renderHook(useDraft);
    act(() => second.result.current[1]({ color: "#654321" }));
    await act(async () => { finish({ color: "#ffffff" }); });
    await act(() => jest.advanceTimersByTimeAsync(250));
    expect((window.electronStore.set as jest.Mock).mock.calls.map(([, value]) => value.color))
      .toEqual(["#123456", "#654321"]);
  });

  it("does not retry an obsolete value during the next edit's debounce", async () => {
    const { result } = renderHook(() =>
      usePersistedDeviceControlState("newer", "light", { color: "#ffffff" })
    );
    await act(flushMicrotasks);
    let fail!: (reply: { success: false }) => void;
    (window.electronStore.set as jest.Mock).mockImplementationOnce(() =>
      new Promise(resolve => { fail = resolve; })
    );
    act(() => result.current[1]({ color: "#123456" }));
    await act(() => jest.advanceTimersByTimeAsync(250));
    act(() => result.current[1]({ color: "#654321" }));
    await act(async () => { fail({ success: false }); });
    await act(() => jest.advanceTimersByTimeAsync(250));
    expect((window.electronStore.set as jest.Mock).mock.calls.map(([, value]) => value.color))
      .toEqual(["#123456", "#654321"]);
  });

  it("does not restart failed retries when the screen closes", async () => {
    const panel = renderHook(() =>
      usePersistedDeviceControlState("failed", "light", { color: "#ffffff" })
    );
    await act(flushMicrotasks);
    (window.electronStore.set as jest.Mock).mockResolvedValue({ success: false });
    act(() => panel.result.current[1]({ color: "#123456" }));
    await act(() => jest.advanceTimersByTimeAsync(250));
    panel.unmount();
    await act(flushMicrotasks);
    expect(window.electronStore.set).toHaveBeenCalledTimes(2);
  });

  it("shows the last saved color while the next screen reads it back", async () => {
    const useDraft = () => usePersistedDeviceControlState("just-saved", "light", { color: "#ffffff" });
    const first = renderHook(useDraft);
    await act(flushMicrotasks);
    act(() => first.result.current[1]({ color: "#123456" }));
    first.unmount();
    await act(flushMicrotasks);
    let finish!: (value: unknown) => void;
    (window.electronStore.get as jest.Mock).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const second = renderHook(useDraft);
    expect(second.result.current[0].color).toBe("#123456");
    await act(async () => { finish({ color: "#654321" }); });
    expect(second.result.current[0].color).toBe("#654321");
  });

  it("retains the other migrated fields after a transient read failure", async () => {
    (window.electronStore.get as jest.Mock)
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("temporary"))
      .mockResolvedValueOnce({ brightness: 42 });
    const { result } = renderHook(() => usePersistedDeviceControlState(
      "recover", "dynamicControls", { setBrightness: 80, setColor: "255:255:255" },
      { legacyState: { namespace: "light", migrate: value => ({ setBrightness: (value as { brightness: number }).brightness }) } }
    ));
    await act(flushMicrotasks);
    act(() => result.current[1](current => ({ ...current, setColor: "18:52:86" })));
    await act(() => jest.advanceTimersByTimeAsync(250));
    expect(window.electronStore.set).toHaveBeenLastCalledWith(
      "deviceControlDrafts.recover.dynamicControls", { setBrightness: 42, setColor: "18:52:86" }
    );
  });

  it("never overwrites an unreadable saved draft with defaults", async () => {
    (window.electronStore.get as jest.Mock).mockRejectedValue(new Error("unavailable"));
    const panel = renderHook(() => usePersistedDeviceControlState("offline", "light", { brightness: 80, color: "#ffffff" }));
    await act(flushMicrotasks);
    act(() => panel.result.current[1](current => ({ ...current, color: "#123456" })));
    await act(() => jest.advanceTimersByTimeAsync(250));
    expect(panel.result.current[0].color).toBe("#123456");
    panel.unmount();
    await act(flushMicrotasks);
    expect(window.electronStore.set).not.toHaveBeenCalled();
  });

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
  });

  it("preserves edits and stored fields across a remount before the first read finishes", async () => {
    const useDraft = () => usePersistedDeviceControlState("slow-load", "light", {
      color: "#ffffff", brightness: 80, colorTemperature: 4000,
    });
    let finishRead!: (value: unknown) => void;
    (window.electronStore.get as jest.Mock).mockImplementationOnce(() =>
      new Promise(resolve => { finishRead = resolve; })
    );
    const first = renderHook(useDraft);
    act(() => first.result.current[1](old => ({ ...old, color: "#123456" })));
    first.unmount();
    const second = renderHook(useDraft);
    expect(second.result.current[0].color).toBe("#123456");
    act(() => second.result.current[1](old => ({ ...old, colorTemperature: 3500 })));
    await act(async () => { finishRead({ color: "#ffffff", brightness: 47, colorTemperature: 5000 }); });
    expect(second.result.current[0]).toEqual({ color: "#123456", brightness: 47, colorTemperature: 3500 });
    second.unmount();
    await act(flushMicrotasks);
    expect(window.electronStore.set).toHaveBeenLastCalledWith(
      "deviceControlDrafts.slow-load.light", { color: "#123456", brightness: 47, colorTemperature: 3500 }
    );
  });

  it.each([true, false])("only retries an inherited write if it failed (success %s)", async success => {
    const useDraft = () => usePersistedDeviceControlState("remount-ack", "light", { color: "#ffffff" });
    let acknowledge!: (result: { success: boolean }) => void;
    (window.electronStore.set as jest.Mock).mockImplementationOnce(() =>
      new Promise(resolve => { acknowledge = resolve; })
    );
    const first = renderHook(useDraft);
    await act(flushMicrotasks);
    act(() => first.result.current[1]({ color: "#123456" }));
    first.unmount();
    const second = renderHook(useDraft);
    await act(flushMicrotasks);
    expect(second.result.current[0].color).toBe("#123456");
    await act(async () => { acknowledge({ success }); });
    second.unmount();
    await act(flushMicrotasks);
    expect(window.electronStore.set).toHaveBeenCalledTimes(success ? 1 : 2);
    expect(window.electronStore.set).toHaveBeenLastCalledWith(
      "deviceControlDrafts.remount-ack.light", { color: "#123456" }
    );
  });

  it("discards a reverted edit before debounce and reads fresh data next time", async () => {
    const useDraft = () => usePersistedDeviceControlState("device-cancel", "light", { color: "#ffffff" });
    const first = renderHook(useDraft);
    await act(flushMicrotasks);
    act(() => first.result.current[1]({ color: "#123456" }));
    act(() => first.result.current[1]({ color: "#ffffff" }));
    first.unmount();
    (window.electronStore.get as jest.Mock).mockResolvedValue({ color: "#abcdef" });
    const second = renderHook(useDraft);
    await act(flushMicrotasks);
    expect(second.result.current[0].color).toBe("#abcdef");
    expect(window.electronStore.set).not.toHaveBeenCalled();
  });

  it("loads persisted values and merges them with defaults", async () => {
    (window.electronStore.get as jest.Mock).mockResolvedValue({
      acTemperature: 24,
    });

    const { result } = renderHook(() =>
      usePersistedDeviceControlState("device-1", "infraredRemote", {
        acTemperature: 26,
        acMode: "2",
      })
    );

    await act(async () => {
      await flushMicrotasks();
    });

    expect(window.electronStore.get).toHaveBeenCalledWith(
      "deviceControlDrafts.device-1.infraredRemote"
    );
    expect(result.current[0]).toEqual({
      acTemperature: 24,
      acMode: "2",
    });
    expect(window.electronStore.set).not.toHaveBeenCalled();
  });

  it("persists updated values after the debounce interval", async () => {
    const { result } = renderHook(() =>
      usePersistedDeviceControlState("device-2", "humidifier", {
        targetHumidify: 60,
        humidifierLevel: 50,
      })
    );

    await act(async () => {
      await flushMicrotasks();
    });

    (window.electronStore.set as jest.Mock).mockClear();

    act(() => {
      result.current[1]((current) => ({
        ...current,
        targetHumidify: 70,
      }));
    });

    act(() => {
      jest.advanceTimersByTime(249);
    });
    expect(window.electronStore.set).not.toHaveBeenCalled();

    await act(async () => {
      jest.advanceTimersByTime(1);
      await flushMicrotasks();
    });

    expect(window.electronStore.set).toHaveBeenCalledWith(
      "deviceControlDrafts.device-2.humidifier",
      {
        targetHumidify: 70,
        humidifierLevel: 50,
      }
    );
  });

  it("keeps edits made before a delayed draft load resolves", async () => {
    let resolveStoredValue!: (value: unknown) => void;
    (window.electronStore.get as jest.Mock).mockImplementation(
      () => new Promise((resolve) => { resolveStoredValue = resolve; })
    );

    const { result } = renderHook(() =>
      usePersistedDeviceControlState("device-3", "infraredRemote", {
        acTemperature: 26,
        acMode: "2",
      })
    );

    act(() => {
      result.current[1]((current) => ({ ...current, acTemperature: 25 }));
    });
    resolveStoredValue({ acTemperature: 21, acMode: "5" });

    await act(async () => {
      await flushMicrotasks();
    });

    expect(result.current[0]).toEqual({ acTemperature: 25, acMode: "5" });
    await act(async () => {
      jest.advanceTimersByTime(250);
      await flushMicrotasks();
    });
    expect(window.electronStore.set).toHaveBeenCalledWith(
      "deviceControlDrafts.device-3.infraredRemote",
      { acTemperature: 25, acMode: "5" }
    );
  });

  it("retries a changed draft after a previous store write failed", async () => {
    const { result } = renderHook(() =>
      usePersistedDeviceControlState("device-4", "humidifier", {
        targetHumidify: 60,
      })
    );
    await act(async () => { await flushMicrotasks(); });

    (window.electronStore.set as jest.Mock)
      .mockResolvedValueOnce({ success: false, error: "temporary" })
      .mockResolvedValue({ success: true });
    act(() => {
      result.current[1]({ targetHumidify: 70 });
    });
    await act(async () => {
      jest.advanceTimersByTime(250);
      await flushMicrotasks();
    });

    act(() => {
      result.current[1]({ targetHumidify: 75 });
    });
    await act(async () => {
      jest.advanceTimersByTime(250);
      await flushMicrotasks();
    });

    expect(window.electronStore.set).toHaveBeenLastCalledWith(
      "deviceControlDrafts.device-4.humidifier",
      { targetHumidify: 75 }
    );
  });

  it("shows an edited value immediately when remounting the same draft key", async () => {
    const options = {
      brightness: 80,
      color: "#ffffff",
    };
    const first = renderHook(() =>
      usePersistedDeviceControlState("device-remount", "light", options)
    );
    await act(async () => { await flushMicrotasks(); });
    act(() => {
      first.result.current[1](current => ({ ...current, color: "#123456" }));
    });

    first.unmount();
    (window.electronStore.get as jest.Mock).mockResolvedValue({
      brightness: 80,
      color: "#ffffff",
    });
    const second = renderHook(() =>
      usePersistedDeviceControlState("device-remount", "light", options)
    );
    await act(async () => { await flushMicrotasks(); });

    expect(second.result.current[0].color).toBe("#123456");
    expect(window.electronStore.set).toHaveBeenCalledWith(
      "deviceControlDrafts.device-remount.light",
      { brightness: 80, color: "#123456" }
    );
  });

  it("writes the final value when a pending write is reverted before its acknowledgement", async () => {
    const { result } = renderHook(() =>
      usePersistedDeviceControlState("device-revert", "light", { color: "#ffffff" })
    );
    await act(async () => { await flushMicrotasks(); });

    let acknowledgeFirstWrite!: (value: { success: boolean }) => void;
    (window.electronStore.set as jest.Mock)
      .mockImplementationOnce(() => new Promise(resolve => { acknowledgeFirstWrite = resolve; }))
      .mockResolvedValue({ success: true });

    act(() => result.current[1]({ color: "#553312" }));
    await act(async () => {
      jest.advanceTimersByTime(250);
      await flushMicrotasks();
    });
    expect(window.electronStore.set).toHaveBeenCalledTimes(1);

    act(() => result.current[1]({ color: "#ffffff" }));
    await act(async () => { jest.advanceTimersByTime(250); });
    await act(async () => { acknowledgeFirstWrite({ success: true }); await flushMicrotasks(); });

    expect(window.electronStore.set).toHaveBeenNthCalledWith(
      1,
      "deviceControlDrafts.device-revert.light",
      { color: "#553312" }
    );
    expect(window.electronStore.set).toHaveBeenNthCalledWith(
      2,
      "deviceControlDrafts.device-revert.light",
      { color: "#ffffff" }
    );
  });

  it("retries a reverted value once when its queued write fails after an earlier write succeeds", async () => {
    const { result, unmount } = renderHook(() =>
      usePersistedDeviceControlState("device-retry-latest", "light", { color: "#ffffff" })
    );
    await act(async () => { await flushMicrotasks(); });

    let acknowledgeFirstWrite!: (value: { success: boolean }) => void;
    (window.electronStore.set as jest.Mock)
      .mockImplementationOnce(() => new Promise(resolve => { acknowledgeFirstWrite = resolve; }))
      .mockResolvedValueOnce({ success: false, error: "temporary" })
      .mockResolvedValueOnce({ success: true });

    act(() => result.current[1]({ color: "#123456" }));
    await act(async () => { jest.advanceTimersByTime(250); await flushMicrotasks(); });
    act(() => result.current[1]({ color: "#ffffff" }));
    await act(async () => { jest.advanceTimersByTime(250); });
    unmount();

    await act(async () => { acknowledgeFirstWrite({ success: true }); await flushMicrotasks(); });
    expect(window.electronStore.set).toHaveBeenCalledTimes(3);
    expect(window.electronStore.set).toHaveBeenNthCalledWith(
      2, "deviceControlDrafts.device-retry-latest.light", { color: "#ffffff" }
    );
    expect(window.electronStore.set).toHaveBeenNthCalledWith(
      3, "deviceControlDrafts.device-retry-latest.light", { color: "#ffffff" }
    );
  });

  it("migrates a legacy draft only when the new namespace has no value", async () => {
    (window.electronStore.get as jest.Mock).mockImplementation(async (key: string) =>
      key === "deviceControlDrafts.device-migration.light"
        ? { brightness: 42, colorTemp: 3500 }
        : undefined
    );
    const { result } = renderHook(() =>
      usePersistedDeviceControlState(
        "device-migration",
        "dynamicControls",
        { setBrightness: 80, setColorTemperature: 4000 },
        {
          legacyState: {
            namespace: "light",
            migrate: (value: unknown) => {
              if (!value || typeof value !== "object") return {};
              const legacy = value as Record<string, unknown>;
              return {
                ...(typeof legacy.brightness === "number" ? { setBrightness: legacy.brightness } : {}),
                ...(typeof legacy.colorTemp === "number" ? { setColorTemperature: legacy.colorTemp } : {}),
              };
            },
          },
        }
      )
    );

    await act(async () => { await flushMicrotasks(); });
    expect(result.current[0]).toEqual({ setBrightness: 42, setColorTemperature: 3500 });
    expect(window.electronStore.get).toHaveBeenCalledWith(
      "deviceControlDrafts.device-migration.dynamicControls"
    );
    expect(window.electronStore.get).toHaveBeenCalledWith(
      "deviceControlDrafts.device-migration.light"
    );

    await act(async () => {
      jest.advanceTimersByTime(250);
      await flushMicrotasks();
    });
    expect(window.electronStore.set).toHaveBeenCalledWith(
      "deviceControlDrafts.device-migration.dynamicControls",
      { setBrightness: 42, setColorTemperature: 3500 }
    );
  });

  it("keeps the new namespace authoritative when it already has saved values", async () => {
    (window.electronStore.get as jest.Mock).mockImplementation(async (key: string) =>
      key === "deviceControlDrafts.device-current.dynamicControls"
        ? { setBrightness: 65 }
        : { brightness: 42 }
    );
    const { result } = renderHook(() =>
      usePersistedDeviceControlState(
        "device-current",
        "dynamicControls",
        { setBrightness: 80 },
        { legacyState: { namespace: "light", migrate: () => ({ setBrightness: 42 }) } }
      )
    );
    await act(async () => { await flushMicrotasks(); });

    expect(result.current[0]).toEqual({ setBrightness: 65 });
    expect(window.electronStore.get).not.toHaveBeenCalledWith(
      "deviceControlDrafts.device-current.light"
    );
  });
});
