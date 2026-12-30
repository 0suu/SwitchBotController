import type { UpdateState } from "../api/updateState";
import { contextBridge, ipcRenderer } from "electron";

// Define the API structure that will be exposed to the renderer
export interface ElectronStoreAPI {
  get: (key: string) => Promise<any>;
  isMemoryOnly?: (key: string) => boolean;
  set: (key: string, value: any) => Promise<{success: boolean, error?: string, memoryOnly?: boolean}>;
  delete: (key: string) => Promise<{success: boolean, error?: string}>;
  getAll: () => Promise<Record<string, any> | undefined>;
}

// Define the SwitchBot API structure
export interface SwitchBotBridgeAPI {
  hasCredentials: () => Promise<boolean>;
  credentialStatus?: () => Promise<import("../main/credentials").CredentialStatus>;
  validateCredentials: (pair: { token: string; secret: string }) => Promise<import("../api/responses").ApiReply>;
  clearCredentials: () => Promise<{ success: boolean; error?: string }>;
  getDevices: () => Promise<any>;
  getDeviceStatus: (deviceId: string) => Promise<any>;
  sendCommand: (deviceId: string, command: string, parameter?: any, commandType?: "command" | "customize") => Promise<any>;
  getScenes: () => Promise<any>;
  executeScene: (sceneId: string) => Promise<any>;
}

const electronStoreApi: ElectronStoreAPI = {
  get: (key) => ipcRenderer.invoke("electron-store-get", key),
  set: (key, val) => ipcRenderer.invoke("electron-store-set", key, val),
  delete: (key) => ipcRenderer.invoke("electron-store-delete", key),
  getAll: () => ipcRenderer.invoke("electron-store-get-all"),
};

// Implement the SwitchBot API bridge
const switchBotBridgeApi: SwitchBotBridgeAPI = {
  hasCredentials: () => ipcRenderer.invoke("credentials-present"),
  credentialStatus: () => ipcRenderer.invoke("credentials-status"),
  validateCredentials: pair => ipcRenderer.invoke("credentials-validate", pair),
  clearCredentials: () => ipcRenderer.invoke("credentials-clear"),
  getDevices: () => ipcRenderer.invoke("switchbot-api-get-devices"),
  getDeviceStatus: (deviceId) => ipcRenderer.invoke("switchbot-api-get-device-status", deviceId),
  sendCommand: (deviceId, command, parameter, commandType) =>
    ipcRenderer.invoke("switchbot-api-send-command", deviceId, command, parameter, commandType),
  getScenes: () => ipcRenderer.invoke("switchbot-api-get-scenes"),
  executeScene: (sceneId) => ipcRenderer.invoke("switchbot-api-execute-scene", sceneId),
};

contextBridge.exposeInMainWorld("electronStore", electronStoreApi);
contextBridge.exposeInMainWorld("switchBotBridge", switchBotBridgeApi);

export interface AutoUpdaterAPI {
  getState(): Promise<UpdateState>;
  checkForUpdates(): Promise<boolean>;
  installUpdate(): Promise<boolean>;
  openDownloads(): Promise<void>;
  onState(callback: (state: UpdateState) => void): () => void;
}
const autoUpdaterApi: AutoUpdaterAPI = {
  getState: () => ipcRenderer.invoke("updater-state"),
  checkForUpdates: () => ipcRenderer.invoke("updater-check"),
  installUpdate: () => ipcRenderer.invoke("updater-install"),
  openDownloads: () => ipcRenderer.invoke("updater-downloads"),
  onState: callback => {
    const listener = (_event: Electron.IpcRendererEvent, state: UpdateState) => callback(state);
    ipcRenderer.on("update-state", listener);
    return () => { ipcRenderer.removeListener("update-state", listener); };
  },
};

contextBridge.exposeInMainWorld("autoUpdater", autoUpdaterApi);
