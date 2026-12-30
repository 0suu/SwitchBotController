import { isMockMode } from "../../../appMode";
import { createMockElectronStore } from "./mockElectronStore";
import { mockSwitchBotBridge } from "../../../api/mockSwitchBotBridge";

export const initializeMockMode = () => {
  if (!isMockMode) return;
  // Refuse a mismatched preload even when a demo renderer is opened by an older desktop build.
  if (window.switchBotBridge || window.electronStore) {
    throw new Error("Demo cannot start with a desktop bridge");
  }
  window.electronStore = createMockElectronStore();
  window.switchBotBridge = mockSwitchBotBridge;
};
