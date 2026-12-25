// src/renderer/src/store/store.ts
import { configureStore } from "@reduxjs/toolkit";
import settingsReducer, { preferenceChange } from "./slices/settingsSlice";
import deviceReducer from "./slices/deviceSlice";
import scenesReducer from "./slices/sceneSlice";

export const store = configureStore({
  reducer: {
    settings: settingsReducer,
    devices: deviceReducer,
    scenes: scenesReducer,
  },
  // Command arguments may contain passcodes. Keep the action history out of Redux DevTools.
  devTools: false,
  middleware: defaults => defaults().concat(() => next => action => {
    const result = next(action);
    const change = preferenceChange(action);
    if (change) {
      void window.electronStore.set(...change).then(saved => {
        if (!saved.success) console.error("Could not save preference", change[0]);
      }).catch(() => console.error("Could not save preference", change[0]));
    }
    return result;
  }),
});

// Infer the `RootState` and `AppDispatch` types from the store itself
export type RootState = ReturnType<typeof store.getState>;
// Inferred type: {settings: SettingsState, devices: DeviceState, ...}
export type AppDispatch = typeof store.dispatch;
