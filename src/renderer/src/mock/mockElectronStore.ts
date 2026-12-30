import type { ElectronStoreAPI } from "../global";

const prefix = "mock-electron-store:";

export const createMockElectronStore = (): ElectronStoreAPI => {
  // Keep only this tab's edits in memory. An unreadable key is not a missing key.
  const unsaved = new Set<string>();
  const memory = new Map<string, unknown>();
  const read = (key: string) => {
    if (memory.has(key)) return memory.get(key);
    let raw: string | null;
    try {
      raw = window.localStorage.getItem(prefix + key);
    } catch (error) {
      // A browser may block storage entirely. Keep demo drafts editable in this tab.
      // Unreadable confirmation preferences must still require confirmation.
      if (key.startsWith("deviceControlDrafts.") && error instanceof DOMException && error.name === "SecurityError") {
        return undefined;
      }
      throw error;
    }
    if (raw === null) return undefined;
    try { return JSON.parse(raw); }
    catch { return raw; }
  };

  return {
    isMemoryOnly: key => unsaved.has(key),
    async get(key) { return read(key); },
    async getAll() {
      const values = Object.fromEntries([...memory].filter(([, value]) => value !== undefined));
      try {
        const storage = window.localStorage;
        for (let i = 0; i < storage.length; i++) {
          const name = storage.key(i);
          if (!name?.startsWith(prefix)) continue;
          const key = name.slice(prefix.length);
          const value = read(key);
          if (value !== undefined) values[key] = value;
        }
      } catch {
        // Demo startup can use defaults if the browser blocks persistent storage.
      }
      return values;
    },
    async set(key, value) {
      memory.set(key, value);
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
      memory.set(key, undefined);
      try {
        window.localStorage.removeItem(prefix + key);
        memory.delete(key);
        unsaved.delete(key);
        return { success: true };
      } catch {
        unsaved.add(key);
        return { success: false, error: "Changes are only available in this tab" };
      }
    },
  };
};
