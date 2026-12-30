import { app, BrowserWindow, dialog, ipcMain, safeStorage, autoUpdater as nativeUpdater, shell, screen } from "electron";
import path from "path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createUpdates, type UpdateMode } from "./updates";
import { restoreBounds } from "./bounds";
import fs from "fs";
import Store from "electron-store";
import { createCredentialStore, hasCredentialValue, readLegacyCredentialConfig, type Credentials } from "./credentials";
import { requestCloud } from "./cloud";
import { autoUpdater } from "electron-updater";

// Define a schema for your store if you want type safety and defaults
interface AppSettings {
  apiToken?: string;
  apiSecret?: string;
  protectedCredentials?: string;
  importLegacyCredentials?: boolean;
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

const rendererDir = path.join(app.getAppPath(), "dist_renderer");
const useDevServer = !app.isPackaged && process.env.NODE_ENV === "development";
function isDemoRenderer() {
  const file = useDevServer ? path.join(app.getAppPath(), "build", "dev-app-mode") : path.join(rendererDir, "app-mode");
  try {
    let mode = fs.readFileSync(file, "utf8");
    if (useDevServer) {
      const dev = JSON.parse(mode);
      if (!Number.isSafeInteger(dev.pid) || dev.pid <= 0) throw new Error("Invalid Vite process");
      // Signal 0 only checks that the Vite process which wrote this marker is still running.
      process.kill(dev.pid, 0);
      mode = dev.mode;
    }
    if (mode === "mock") return true;
    if (mode === "desktop" && (!useDevServer || process.env.VITE_APP_MODE !== "mock")) return false;
  } catch {
    // Do not fall back to a real profile if the renderer bundle is incomplete.
  }
  dialog.showErrorBox("SwitchBot Controller", "Cannot determine the app mode. Rebuild or reinstall the app.");
  process.exit(1);
}

const demo = isDemoRenderer();

// Separate Chromium storage and the single-instance lock as well as app preferences.
if (demo) {
  const profile = path.join(app.getPath("userData"), "demo");
  try {
    fs.mkdirSync(profile, { recursive: true });
    app.setPath("userData", profile);
    app.setPath("sessionData", profile);
  } catch {
    dialog.showErrorBox("SwitchBot Controller", "Cannot open the demo profile. Check the app data folder permissions.");
    process.exit(1);
  }
}

function openSettings() {
  // Migrate config from v1.1.0 ("app/switchbot-client-config.json") to v1.2.0.
  // In v1.1.0 package.json name was "app", so userData was "%APPDATA%/app/".
  // Now name is "switchbot-controller", so userData is "%APPDATA%/switchbot-controller/".
  const newUserDataPath = app.getPath("userData");
  const oldUserDataPath = path.join(path.dirname(newUserDataPath), "app");
  const oldConfigPath = path.join(oldUserDataPath, "switchbot-client-config.json");
  const newConfigPath = path.join(newUserDataPath, "switchbot-controller-config.json");
  const readLegacyConfig = () => readLegacyCredentialConfig(() => fs.readFileSync(oldConfigPath, "utf8"));

  let current: Store<AppSettings>;
  try {
    const legacy = fs.statSync(newConfigPath, { throwIfNoEntry: false }) ? undefined : readLegacyConfig();
    let defaults: AppSettings | undefined;
    if (legacy) {
      // Let the store atomically initialize preferences without copying v1.1 plaintext.
      const { apiToken, apiSecret, protectedCredentials, importLegacyCredentials, ...preferences } = legacy;
      defaults = preferences as AppSettings;
      if (hasCredentialValue(apiToken) || hasCredentialValue(apiSecret)) defaults.importLegacyCredentials = true;
    }
    current = new Store<AppSettings>({ schema, name: "switchbot-controller-config", defaults });
  } catch (error) {
    // Creating an empty store here would permanently skip migration on the next startup.
    console.error("[Main] Failed to open or migrate settings:", error);
    dialog.showErrorBox("SwitchBot Controller",
      `Cannot open or migrate the settings. Check their contents and permissions before restarting.\n${newConfigPath}\n${oldConfigPath}`);
    process.exit(1);
  }
  // Only inspect this exact legacy file. Do not open it as a writable Store during migration.
  const legacyCredentials = {
    read: readLegacyConfig,
    has() {
      const legacy = readLegacyConfig();
      return !!legacy && (hasCredentialValue(legacy.apiToken) || hasCredentialValue(legacy.apiSecret));
    },
    clear() {
      const legacyConfig = readLegacyConfig();
      if (!legacyConfig || (!Object.hasOwn(legacyConfig, "apiToken") && !Object.hasOwn(legacyConfig, "apiSecret"))) return;
      const legacy = new Store<AppSettings>({ name: "switchbot-client-config", cwd: oldUserDataPath });
      const next = legacy.store;
      delete next.apiToken;
      delete next.apiSecret;
      legacy.store = next;
    },
  };
  return { current, legacyCredentials };
}

const primary = !app.isPackaged || app.requestSingleInstanceLock();
const settings = primary && !demo ? openSettings() : undefined;
const store = settings?.current;

function createWindow(): BrowserWindow {
  const savedBounds = store?.get("windowBounds") as AppSettings["windowBounds"];

  const mainWindow = new BrowserWindow({
    ...restoreBounds(savedBounds, screen.getAllDisplays().map(display => display.workArea)),
    webPreferences: {
      preload: demo ? undefined : path.join(__dirname, "../preload/preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
    },
    autoHideMenuBar: true, // Hide the default menu bar
  });

  // Save only normal bounds. Flush the last movement before the window is destroyed.
  let saveTimeout: ReturnType<typeof setTimeout> | undefined;
  const saveBounds = () => {
    clearTimeout(saveTimeout);
    if (mainWindow.isDestroyed() || mainWindow.isMinimized() ||
        mainWindow.isMaximized() || mainWindow.isFullScreen()) return;
    try {
      store?.set("windowBounds", mainWindow.getBounds());
    } catch {
      console.error("Failed to save window position");
    }
  };
  const scheduleSave = () => {
    clearTimeout(saveTimeout);
    saveTimeout = setTimeout(saveBounds, 500);
  };
  mainWindow.on("resize", scheduleSave);
  mainWindow.on("move", scheduleSave);
  mainWindow.on("close", saveBounds);
  mainWindow.on("closed", () => clearTimeout(saveTimeout));

  if (useDevServer) {
    mainWindow.loadURL("http://localhost:5173"); // Vite dev server URL
    mainWindow.webContents.openDevTools();
  } else {
    // Use an absolute path for production
    const rendererPath = path.join(rendererDir, "index.html");
    console.log("[Main] Loading renderer from:", rendererPath);
    mainWindow.loadFile(rendererPath);
  }

  return mainWindow;
}

if (!primary) {
  app.quit();
} else {
  app.on("second-instance", () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win?.isMinimized()) win.restore();
    win?.show();
    win?.focus();
  });
  app.whenReady().then(async () => {
    if (!demo) await setupAutoUpdater();
    createWindow();
    app.on("activate", () => {
      if (!BrowserWindow.getAllWindows().length) createWindow();
    });
  });
}

app.on("window-all-closed", function () {
  if (process.platform !== "darwin") app.quit();
});

if (settings) registerDesktopHandlers(settings.current, settings.legacyCredentials);

function registerDesktopHandlers(
  store: Store<AppSettings>,
  legacyCredentials: ReturnType<typeof openSettings>["legacyCredentials"],
) {
  const credentials = createCredentialStore(store, {
    available: async () => await safeStorage.isAsyncEncryptionAvailable() &&
      (process.platform !== "linux" || safeStorage.getSelectedStorageBackend() !== "basic_text"),
    encrypt: value => safeStorage.encryptStringAsync(value),
    decrypt: value => safeStorage.decryptStringAsync(value),
  }, legacyCredentials);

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
  ipcMain.handle("credentials-status", () => credentials.status());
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
      return { success: false, error: "Credential removal incomplete" };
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
}

// The updater outlives renderer windows on macOS. Subscribe only once.
async function setupAutoUpdater() {
  let mode: UpdateMode = "automatic";
  if (process.platform === "darwin") {
    mode = "manual";
    if (app.isPackaged) {
      try {
        const bundle = path.resolve(process.execPath, "../../..");
        const { stderr } = await promisify(execFile)("/usr/bin/codesign", ["-dv", "--verbose=4", bundle], { timeout: 3000 });
        if (/^Authority=Developer ID Application:/m.test(stderr)) mode = "native-mac";
      } catch {
        // Ad-hoc and unsigned builds use the public downloads page.
      }
    }
  }
  autoUpdater.autoDownload = mode !== "manual";
  autoUpdater.autoInstallOnAppQuit = mode !== "manual";
  const updates = createUpdates(mode, state => {
    for (const win of BrowserWindow.getAllWindows()) {
      if (!win.isDestroyed()) win.webContents.send("update-state", state);
    }
  });
  autoUpdater.on("checking-for-update", updates.checking);
  autoUpdater.on("update-available", info => updates.available(info.version));
  autoUpdater.on("download-progress", progress => updates.progress(progress.percent));
  autoUpdater.on("update-downloaded", info => updates.downloaded(info.version));
  autoUpdater.on("update-not-available", updates.noUpdate);
  autoUpdater.on("error", updates.error);
  if (mode === "native-mac") {
    nativeUpdater.on("update-downloaded", updates.nativeReady);
  }

  async function check() {
    if (!app.isPackaged) {
      updates.error();
      return false;
    }
    return updates.check(() => autoUpdater.checkForUpdates());
  }
  ipcMain.handle("updater-state", updates.state);
  ipcMain.handle("updater-check", check);
  ipcMain.handle("updater-install", () =>
    updates.install(() => autoUpdater.quitAndInstall(false, true)));
  ipcMain.handle("updater-downloads", async () => {
    try {
      await shell.openExternal("https://github.com/0suu/SwitchBotController/releases/latest");
    } catch {
      updates.error();
    }
  });
  if (app.isPackaged) setTimeout(check, 3000);
}
