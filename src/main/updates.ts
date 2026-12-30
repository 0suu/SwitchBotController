import type { UpdateState } from "../api/updateState";

export type UpdateMode = "automatic" | "native-mac" | "manual";

export function createUpdates(mode: UpdateMode, send: (state: UpdateState) => void) {
  let checkId = 0;
  let current: UpdateState = { phase: "idle" };
  function set(next: UpdateState) {
    current = next;
    send(next);
  }
  function error() { set({ phase: "error" }); }
  return {
    state: () => current,
    canCheck: () => ["idle", "error", "current", "manual"].includes(current.phase),
    checking: () => set({ phase: "checking" }),
    async check(request: () => Promise<{ downloadPromise?: Promise<unknown> | null } | null>) {
      if (!this.canCheck()) return false;
      const id = ++checkId;
      this.checking();
      try {
        const result = await request();
        // Cancellations can reject without an error event. Never invalidate a retry.
        void result?.downloadPromise?.catch(() => {
          if (checkId === id && current.phase === "downloading") error();
        });
        if (!result && id === checkId) error();
        return !!result;
      } catch {
        if (id === checkId) error();
        return false;
      }
    },
    available: (version: string) => set(mode === "manual"
      ? { phase: "manual", version } : { phase: "downloading", version, percent: 0 }),
    progress(percent: number) {
      if (current.phase === "downloading") set({ ...current, percent: Math.max(0, Math.min(100, percent)) });
    },
    downloaded(version: string) {
      if (current.phase !== "downloading") return;
      set({ phase: mode === "native-mac" ? "verifying" : "ready", version });
    },
    nativeReady() {
      if (current.phase === "verifying") set({ phase: "ready", version: current.version });
    },
    noUpdate: () => set({ phase: "current" }),
    error,
    install(action: () => void) {
      if (current.phase !== "ready") return false;
      set({ phase: "installing", version: current.version });
      try {
        action();
        return true;
      } catch {
        error();
        return false;
      }
    },
  };
}
