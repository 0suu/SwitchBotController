import { createSlice, type PayloadAction } from "@reduxjs/toolkit";
import type { RootState, AppDispatch } from "../store";
import { deviceListFrom, switchBotApi } from "../../../../api/apiClient";
import { isMockMode } from "../../../../appMode";
import { isValidPollingInterval as validInterval } from "../../devicePolling";
import { sessionChanged, sessionRefreshed } from "../session";

export interface SettingsState {
  hasCredentials: boolean;
  incompleteCredentials: boolean;
  unsavedPreferences: "failed" | "retrying" | null;
  isTokenValidated: boolean;
  authBusy: boolean;
  initialized: boolean;
  validationMessage: string | null;
  validationError: boolean;
  pollingIntervalSeconds: number;
  theme: "light" | "dark" | "system";
  language: "en" | "ja";
  pinnedEnvironmentDeviceIds: string[];
}

const initialState: SettingsState = {
  hasCredentials: isMockMode,
  incompleteCredentials: false,
  unsavedPreferences: null,
  isTokenValidated: false,
  authBusy: false,
  initialized: false,
  validationMessage: null,
  validationError: false,
  pollingIntervalSeconds: isMockMode ? 30 : 60,
  theme: "system",
  language: "en",
  pinnedEnvironmentDeviceIds: [],
};

const settingsSlice = createSlice({
  name: "settings",
  initialState,
  reducers: {
    started: state => {
      state.authBusy = true;
      state.validationError = false;
      state.validationMessage = null;
    },
    restored: (state, { payload }: PayloadAction<Partial<SettingsState>>) => {
      Object.assign(state, payload);
    },
    finished: (state, { payload }: PayloadAction<{ message?: string; error?: string }>) => {
      state.authBusy = false;
      state.initialized = true;
      state.validationMessage = payload.error ?? payload.message ?? null;
      state.validationError = !!payload.error;
    },
    setPollingInterval(state, { payload }: PayloadAction<number>) {
      if (validInterval(payload)) state.pollingIntervalSeconds = payload;
    },
    setLanguage(state, { payload }: PayloadAction<SettingsState["language"]>) { state.language = payload; },
    setTheme(state, { payload }: PayloadAction<SettingsState["theme"]>) { state.theme = payload; },
    setPinnedEnvironmentDeviceIds(state, { payload }: PayloadAction<string[]>) {
      state.pinnedEnvironmentDeviceIds = payload;
    },
    setUnsavedPreferences(state, { payload }: PayloadAction<SettingsState["unsavedPreferences"]>) {
      state.unsavedPreferences = payload;
    },
  },
  extraReducers: builder => {
    builder.addCase(sessionChanged, (state, { payload }) => {
      state.isTokenValidated = !!payload;
      state.hasCredentials = !!payload;
      state.incompleteCredentials = false;
    });
    builder.addCase(sessionRefreshed, state => {
      state.isTokenValidated = true;
      state.hasCredentials = true;
    });
  },
});

const { started, restored, finished } = settingsSlice.actions;
export const { setLanguage, setTheme, setPollingInterval, setPinnedEnvironmentDeviceIds, setUnsavedPreferences } = settingsSlice.actions;

// Only user edits generate writes. Restore and migration never call these actions.
export function preferenceChange(action: unknown): [string, unknown] | undefined {
  if (setPollingInterval.match(action) && validInterval(action.payload)) return ["pollingIntervalSeconds", action.payload];
  if (setTheme.match(action)) return ["theme", action.payload];
  if (setLanguage.match(action)) return ["language", action.payload];
  if (setPinnedEnvironmentDeviceIds.match(action)) return ["pinnedEnvironmentDeviceIds", action.payload];
}

async function restorePreferences(): Promise<Partial<SettingsState>> {
  const prefs = await window.electronStore.getAll() ?? {};
  const result: Partial<SettingsState> = {};
  const { theme, language, pollingIntervalSeconds, pinnedEnvironmentDeviceIds, pinnedEnvironmentDeviceId } = prefs;
  if (validInterval(pollingIntervalSeconds)) result.pollingIntervalSeconds = pollingIntervalSeconds;
  if (theme === "light" || theme === "dark" || theme === "system") result.theme = theme;
  if (language === "en" || language === "ja") result.language = language;
  if (Array.isArray(pinnedEnvironmentDeviceIds)) {
    result.pinnedEnvironmentDeviceIds = pinnedEnvironmentDeviceIds.filter(id => typeof id === "string");
  } else if (typeof pinnedEnvironmentDeviceId === "string") {
    const ids = [pinnedEnvironmentDeviceId];
    result.pinnedEnvironmentDeviceIds = ids;
    try {
      const saved = await window.electronStore.set("pinnedEnvironmentDeviceIds", ids);
      if (saved.success) await window.electronStore.delete("pinnedEnvironmentDeviceId");
    } catch {
      // Retry on next startup with the legacy key intact.
    }
  }
  return result;
}

type AuthOperation = "load" | "retry" | "clear" | { token: string; secret: string };

// A single operation owns validation and storage across screen unmounts. Keep input out of action metadata.
const authenticate = (operation: AuthOperation) => async (dispatch: AppDispatch, getState: () => RootState) => {
  const current = getState().settings;
  if (current.authBusy || (operation === "load" && current.initialized)) return false;
  const deviceListRevision = getState().devices.deviceListRevision;
  dispatch(started());
  try {
    if (operation === "load") dispatch(restored(await restorePreferences()));
    if (operation === "load" || (operation === "retry" && !current.isTokenValidated)) {
      const bridge = window.switchBotBridge;
      const status = isMockMode ? "ready" : bridge.credentialStatus
        ? await bridge.credentialStatus().catch(() => "unavailable")
        : await bridge.hasCredentials() ? "ready" : "none";
      dispatch(restored({ hasCredentials: status === "ready" || status === "unavailable", incompleteCredentials: status === "incomplete" }));
      if (status === "unavailable") {
        dispatch(finished({ error: "Cannot access saved credentials. Check your system permissions or unlock your keychain, then retry." }));
        return false;
      }
      if (status !== "ready") {
        dispatch(finished(status === "incomplete"
          ? { error: "Saved credentials cannot be used. Enter both values or clear them in Settings. If clearing fails, check the settings file contents and permissions, then retry before restarting." }
          : {}));
        return operation === "load";
      }
    }
    if (operation === "clear" && !isMockMode) {
      const result = await window.switchBotBridge.clearCredentials();
      if (!result.success) throw new Error("Credential removal incomplete");
      dispatch(sessionChanged(null));
      dispatch(finished({ message: "Credentials cleared" }));
      return true;
    }
    const list = typeof operation === "object" && !isMockMode
      ? deviceListFrom(await window.switchBotBridge.validateCredentials(operation))
      : await switchBotApi.getDevices();
    if (operation === "retry") dispatch(sessionRefreshed({ ...list, deviceListRevision }));
    else dispatch(sessionChanged(list));
    dispatch(finished({ message: isMockMode ? "Demo mode" : "Credentials validated" }));
    return true;
  } catch (error) {
    if (operation === "clear" && !isMockMode) {
      // A partial clear must not keep an authenticated device session active.
      dispatch(sessionChanged(null));
      dispatch(restored({ incompleteCredentials: true }));
      dispatch(finished({ error: "Credential removal incomplete" }));
    } else {
      dispatch(finished({ error: error instanceof Error ? error.message : "Validation failed" }));
    }
    return false;
  }
};

export const loadApiCredentials = () => authenticate("load");
export const testApiCredentials = () => authenticate("retry");
export const validateAndSaveApiCredentials = (pair: { token: string; secret: string }) => authenticate(pair);
export const clearApiCredentials = () => authenticate("clear");

export const selectHasCredentials = (state: RootState) => state.settings.hasCredentials;
export const selectIsTokenValidated = (state: RootState) => state.settings.isTokenValidated;
export const selectValidationMessage = (state: RootState) => state.settings.validationMessage;
export const selectPollingInterval = (state: RootState) => state.settings.pollingIntervalSeconds;
export const selectTheme = (state: RootState) => state.settings.theme;
export const selectLanguage = (state: RootState) => state.settings.language;
export const selectPinnedEnvironmentDeviceIds = (state: RootState) => state.settings.pinnedEnvironmentDeviceIds;

export default settingsSlice.reducer;
