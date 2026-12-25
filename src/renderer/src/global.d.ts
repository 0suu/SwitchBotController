import type { AutoUpdaterAPI, ElectronStoreAPI, SwitchBotBridgeAPI } from "../../preload/preload";

export type { AutoUpdaterAPI, ElectronStoreAPI, SwitchBotBridgeAPI };
declare global {
  interface Window {
    electronStore: ElectronStoreAPI;
    switchBotBridge: SwitchBotBridgeAPI;
    autoUpdater: AutoUpdaterAPI;
  }
}
