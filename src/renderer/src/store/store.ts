// src/renderer/src/store/store.ts
import { configureStore, createAction, type Middleware } from "@reduxjs/toolkit";
import settingsReducer, { preferenceChange, setUnsavedPreferences } from "./slices/settingsSlice";
import deviceReducer, { setDeviceOrder } from "./slices/deviceSlice";
import scenesReducer, { setNightLightSceneForDevice, setSceneOrder } from "./slices/sceneSlice";

export const retryFailedPreferenceSaves = createAction("preferences/retryFailedSaves");

export function createPreferencePersistenceMiddleware(): Middleware {
  return api => {
    const saves = new Map<string, { value: unknown; failed: boolean; saving: boolean }>();

    const syncWarning = () => {
      const failed = [...saves.values()].filter(save => save.failed);
      const unsaved = failed.some(save => !save.saving) ? "failed" : failed.length ? "retrying" : null;
      if ((api.getState() as RootState).settings.unsavedPreferences !== unsaved) {
        api.dispatch(setUnsavedPreferences(unsaved));
      }
    };

    const persist = async (key: string, value: unknown, previouslyFailed = false) => {
      const save = { value, failed: previouslyFailed, saving: true };
      saves.set(key, save);
      syncWarning();
      try {
        const result = await window.electronStore.set(key, value);
        if (saves.get(key) !== save) return;
        if (!result?.success) throw new Error(result?.error || "Failed to save preference");
        saves.delete(key);
      } catch (error) {
        if (saves.get(key) !== save) return;
        save.failed = true;
        save.saving = false;
        console.error("Could not save preference", key, error);
      }
      syncWarning();
    };

    return next => action => {
      const result = next(action);
      if (retryFailedPreferenceSaves.match(action)) {
        for (const [key, save] of saves) {
          if (save.failed && !save.saving) void persist(key, save.value, true);
        }
        return result;
      }

      const state = api.getState() as RootState;
      const preference = preferenceChange(action) ??
        (setDeviceOrder.match(action) ? ["deviceOrder", state.devices.deviceOrder] as const : undefined) ??
        (setSceneOrder.match(action) ? ["sceneOrder", state.scenes.sceneOrder] as const : undefined) ??
        (setNightLightSceneForDevice.match(action)
          ? ["nightLightSceneAssignments", state.scenes.nightLightSceneMap] as const
          : undefined);
      if (preference) void persist(preference[0], preference[1], saves.get(preference[0])?.failed);
      return result;
    };
  };
}

export const store = configureStore({
  reducer: {
    settings: settingsReducer,
    devices: deviceReducer,
    scenes: scenesReducer,
  },
  // Command arguments may contain passcodes. Keep the action history out of Redux DevTools.
  devTools: false,
  middleware: defaults => defaults().concat(createPreferencePersistenceMiddleware()),
});

// Infer the `RootState` and `AppDispatch` types from the store itself
export type RootState = ReturnType<typeof store.getState>;
// Inferred type: {settings: SettingsState, devices: DeviceState, ...}
export type AppDispatch = typeof store.dispatch;
