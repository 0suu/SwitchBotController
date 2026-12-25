import { act, renderHook } from "@testing-library/react";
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

  afterEach(() => {
    jest.runOnlyPendingTimers();
    jest.useRealTimers();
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
});
