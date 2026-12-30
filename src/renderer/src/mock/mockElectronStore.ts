import type { ElectronStoreAPI } from "../global";

const prefix = "mock-electron-store:";

export const createMockElectronStore = (): ElectronStoreAPI => {
  // Snapshot once. If browser storage is unavailable, retain this tab's edits in memory.
  const unsaved = new Set<string>();
  const memory: Record<string, unknown> = {};
  try {
    const storage = window.localStorage;
    for (let i = 0; i < storage.length; i++) {
      const name = storage.key(i);
      if (!name?.startsWith(prefix)) continue;
      const raw = storage.getItem(name);
      if (raw === null) continue;
      try { memory[name.slice(prefix.length)] = JSON.parse(raw); }
      catch { memory[name.slice(prefix.length)] = raw; }
    }
  } catch {
    // Storage may be blocked in private browsing.
  }

  return {
    isMemoryOnly: key => unsaved.has(key),
    async get(key) { return memory[key]; },
    async getAll() { return { ...memory }; },
    async set(key, value) {
      memory[key] = value;
      try {
        window.localStorage.setItem(prefix + key, JSON.stringify(value));
        unsaved.delete(key);
        return { success: true };
      } catch {
        unsaved.add(key);
        return { success: false, memoryOnly: true, error: "Changes are only available in this tab" };
      }
    },
    async delete(key) {
      delete memory[key];
      try {
        window.localStorage.removeItem(prefix + key);
        unsaved.delete(key);
        return { success: true };
      } catch {
        return { success: false, error: "Changes are only available in this tab" };
      }
    },
  };
};
