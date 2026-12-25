import { app, BrowserWindow, ipcMain, safeStorage } from "electron";
import path from "path";
import fs from "fs";
import Store from "electron-store";
import { createCredentialStore, type Credentials } from "./credentials";
import { requestCloud } from "./cloud";
import { autoUpdater } from "electron-updater";

// Define a schema for your store if you want type safety and defaults
interface AppSettings {
  apiToken?: string;
  apiSecret?: string;
  protectedCredentials?: string;
  pollingIntervalSeconds?: number;
  theme?: "light" | "dark" | "system";
  logRetentionDays?: number;
  language?: "en" | "ja";
  deviceOrder?: string[];
  sceneOrder?: string[];
  nightLightSceneAssignments?: Record<string, string>;
  lastView?: "list" | "settings" | "scenes";
  confirmOnOffPressActions?: Record<string, boolean>;
  deviceControlDrafts?: Record<string, Record<string, unknown>>;
  windowBounds?: { width: number; height: number; x: number; y: number };
}

const schema = {
  apiToken: { type: "string" },
  apiSecret: { type: "string" },
  protectedCredentials: { type: "string" },
  pollingIntervalSeconds: { type: "number", default: 60 },
  theme: { type: "string", default: "dark" },
  logRetentionDays: { type: "number", default: 7 },
  language: { type: "string", default: "en" },
  deviceOrder: {
    type: "array",
    items: { type: "string" },
    default: [],
  },
  sceneOrder: {
    type: "array",
    items: { type: "string" },
    default: [],
  },
  nightLightSceneAssignments: {
    type: "object",
    default: {},
    additionalProperties: { type: "string" },
  },
  lastView: { type: "string", default: "list" },
  confirmOnOffPressActions: {
    type: "object",
    default: {},
    additionalProperties: { type: "boolean" },
  },
  deviceControlDrafts: {
    type: "object",
    default: {},
    additionalProperties: {
      type: "object",
      additionalProperties: true,
    },
  },
  windowBounds: {
    type: "object",
    properties: {
      width: { type: "number" },
      height: { type: "number" },
      x: { type: "number" },
      y: { type: "number" },
    },
  },
};

// Migrate config from v1.1.0 ("app/switchbot-client-config.json") to v1.2.0.
// In v1.1.0 package.json name was "app", so userData was "%APPDATA%/app/".
// Now name is "switchbot-controller", so userData is "%APPDATA%/switchbot-controller/".
const newUserDataPath = app.getPath("userData");
const oldUserDataPath = path.join(path.dirname(newUserDataPath), "app");
const oldConfigPath = path.join(oldUserDataPath, "switchbot-client-config.json");
const newConfigPath = path.join(newUserDataPath, "switchbot-controller-config.json");
if (fs.existsSync(oldConfigPath) && !fs.existsSync(newConfigPath)) {
  try {
    fs.mkdirSync(newUserDataPath, { recursive: true });
    fs.copyFileSync(oldConfigPath, newConfigPath);
    console.log("[Main] Migrated config from", oldConfigPath, "to", newConfigPath);
  } catch (error) {
    console.error("[Main] Failed to migrate config:", error);
  }
}

const store = new Store<AppSettings>({
  schema,
  name: "switchbot-controller-config", // Name of the config file (without extension)
});


function createWindow(): BrowserWindow {
  const savedBounds = store.get("windowBounds") as AppSettings["windowBounds"];

  const mainWindow = new BrowserWindow({
    width: savedBounds?.width ?? 1000,
    height: savedBounds?.height ?? 700,
    x: savedBounds?.x,
    y: savedBounds?.y,
    webPreferences: {
      preload: path.join(__dirname, "../preload/preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
    autoHideMenuBar: true, // Hide the default menu bar
  });

  // Save window bounds on move and resize (debounced)
  let saveTimeout: ReturnType<typeof setTimeout>;
  const saveBounds = () => {
    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(() => {
      if (!mainWindow.isDestroyed() && !mainWindow.isMinimized() && !mainWindow.isMaximized()) {
        store.set("windowBounds", mainWindow.getBounds());
      }
    }, 500);
  };
  mainWindow.on("resize", saveBounds);
  mainWindow.on("move", saveBounds);

  if (process.env.NODE_ENV === "development") {
    mainWindow.loadURL("http://localhost:5173"); // Vite dev server URL
    mainWindow.webContents.openDevTools();
  } else {
    // Use an absolute path for production
    const rendererPath = path.join(app.getAppPath(), "dist_renderer", "index.html");
    console.log("[Main] Loading renderer from:", rendererPath);
    mainWindow.loadFile(rendererPath);
  }

  return mainWindow;
}

app.whenReady().then(() => {
  const win = createWindow();
  setupAutoUpdater(win);

  // Check for updates after a short delay (skip in dev — app is not packaged)
  if (app.isPackaged) {
    setTimeout(() => {
      autoUpdater.checkForUpdates().catch((err) => {
        console.error("[AutoUpdater] Initial check failed:", err.message);
      });
    }, 3000);
  }

  app.on("activate", function () {
    if (BrowserWindow.getAllWindows().length === 0) {
      const newWin = createWindow();
      setupAutoUpdater(newWin);
    }
  });
});

app.on("window-all-closed", function () {
  if (process.platform !== "darwin") app.quit();
});

const credentials = createCredentialStore(store, {
  available: async () => await safeStorage.isAsyncEncryptionAvailable() &&
    (process.platform !== "linux" || safeStorage.getSelectedStorageBackend() !== "basic_text"),
  encrypt: value => safeStorage.encryptStringAsync(value),
  decrypt: value => safeStorage.decryptStringAsync(value),
});

// Only expose preferences. The renderer never reads saved credentials.
const preferenceKeys = new Set([
  "pollingIntervalSeconds", "theme", "language", "deviceOrder", "sceneOrder", "lastView",
  "nightLightSceneAssignments", "confirmOnOffPressActions", "deviceControlDrafts",
  "pinnedEnvironmentDeviceIds", "pinnedEnvironmentDeviceId", "logRetentionDays",
]);
function assertPreference(key: string) {
  if (!preferenceKeys.has(key.split(".")[0])) throw new Error("Unknown preference");
}
ipcMain.handle("electron-store-get", (_event, key: string) => {
  assertPreference(key);
  return store.get(key);
});
ipcMain.handle("electron-store-get-all", () =>
  Object.fromEntries(Object.entries(store.store).filter(([key]) => preferenceKeys.has(key)))
);
ipcMain.handle("electron-store-set", (_event, key: string, value) => {
  assertPreference(key);
  try {
    store.set(key, value);
    return { success: true };
  } catch {
    return { success: false, error: "Failed to save settings" };
  }
});
ipcMain.handle("electron-store-delete", (_event, key: string) => {
  assertPreference(key);
  try {
    store.delete(key);
    return { success: true };
  } catch {
    return { success: false, error: "Failed to delete settings" };
  }
});

ipcMain.handle("credentials-present", () => credentials.has());
ipcMain.handle("credentials-validate", async (_event, candidate: Credentials) => {
  try {
    return await credentials.validate(candidate, pair => requestCloud(pair, "/devices"));
  } catch {
    return { success: false, error: "Cannot save protected credentials" };
  }
});
ipcMain.handle("credentials-clear", async () => {
  try {
    await credentials.clear();
    return { success: true };
  } catch {
    return { success: false, error: "Cannot clear saved credentials" };
  }
});
async function cloud(url: string, body?: unknown) {
  try {
    return requestCloud(await credentials.read(), url, body);
  } catch {
    return { success: false, error: "Cannot access protected credentials" };
  }
}
ipcMain.handle("switchbot-api-get-devices", () => cloud("/devices"));
ipcMain.handle("switchbot-api-get-device-status", (_event, id) =>
  cloud(`/devices/${encodeURIComponent(id)}/status`)
);
ipcMain.handle("switchbot-api-send-command", (_event, id, command, parameter = "default", commandType = "command") =>
  cloud(`/devices/${encodeURIComponent(id)}/commands`, { command, parameter, commandType })
);
ipcMain.handle("switchbot-api-get-scenes", () => cloud("/scenes"));
ipcMain.handle("switchbot-api-execute-scene", (_event, id) =>
  cloud(`/scenes/${encodeURIComponent(id)}/execute`, {})
);

// ── Auto-updater ────────────────────────────────────────────────────────
autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;

function setupAutoUpdater(win: BrowserWindow) {
  // Remove all previous listeners to avoid duplicates on window re-creation (macOS)
  autoUpdater.removeAllListeners();

  const send = (channel: string, ...args: any[]) => {
    if (!win.isDestroyed()) {
      win.webContents.send(channel, ...args);
    }
  };

  autoUpdater.on("update-available", (info) => {
    console.log("[AutoUpdater] Update available:", info.version);
    send("update-available", { version: info.version });
  });

  autoUpdater.on("update-not-available", () => {
    console.log("[AutoUpdater] No update available.");
    send("update-not-available");
  });

  autoUpdater.on("download-progress", (progress) => {
    console.log(`[AutoUpdater] Download progress: ${Math.round(progress.percent)}%`);
    send("update-download-progress", { percent: progress.percent });
  });

  autoUpdater.on("update-downloaded", (info) => {
    console.log("[AutoUpdater] Update downloaded:", info.version);
    send("update-downloaded", { version: info.version });
  });

  autoUpdater.on("error", (err) => {
    console.error("[AutoUpdater] Error:", err.message);
    send("update-error", { message: err.message });
  });
}

ipcMain.handle("updater-check", async () => {
  if (!app.isPackaged) {
    return { success: false, error: "Update check is not available in development mode." };
  }
  try {
    const result = await autoUpdater.checkForUpdates();
    return { success: true, version: result?.updateInfo?.version };
  } catch (error: any) {
    console.error("[AutoUpdater] Check failed:", error.message);
    return { success: false, error: error.message };
  }
});

ipcMain.handle("updater-install", () => {
  autoUpdater.quitAndInstall(false, true);
});

console.log("[Main] electron-store initialized. IPC handlers ready.");
console.log("[Main] SwitchBot API IPC handlers ready.");
console.log("[Main] Config file path:", store.path);
