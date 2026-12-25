import { createAsyncThunk, createSlice, PayloadAction } from "@reduxjs/toolkit";
import { switchBotApi } from "../../../../api/apiClient";
import { SceneSummary } from "../../../../api/types";
import { RootState } from "../store";
import { isMockMode } from "../../../../appMode";
import { sessionChanged } from "../session";

export interface ScenesState {
  scenes: SceneSummary[];
  isLoading: boolean;
  error: string | null;
  executingById: Record<string, boolean>;
  executionErrorById: Record<string, string | undefined>;
  lastFetched: number | null;
  lastExecutedSceneId: string | null;
  sceneOrder: string[];
  sceneOrderLoaded: boolean;
  nightLightSceneMap: Record<string, string | undefined>;
  nightLightScenesLoaded: boolean;
  sessionGeneration: number;
  fetchRequestId: string | null;
}

const SCENE_ORDER_STORAGE_KEY = "sceneOrder";
const NIGHT_LIGHT_SCENE_STORAGE_KEY = "nightLightSceneAssignments";

const persistSceneOrder = (order: string[]) => {
  void window.electronStore
    .set(SCENE_ORDER_STORAGE_KEY, order)
    .then((result) => {
      if (result && !result.success) {
        console.error("Failed to persist scene order:", result.error || "Unknown error");
      }
    })
    .catch((error) => {
      console.error("Failed to persist scene order:", error);
    });
};

const persistNightLightScenes = (map: Record<string, string | undefined>) => {
  void window.electronStore
    .set(NIGHT_LIGHT_SCENE_STORAGE_KEY, map)
    .then((result) => {
      if (result && !result.success) {
        console.error("Failed to persist night-light scene assignments:", result.error || "Unknown error");
      }
    })
    .catch((error) => {
      console.error("Failed to persist night-light scene assignments:", error);
    });
};

const initialState: ScenesState = {
  scenes: [],
  isLoading: false,
  error: null,
  executingById: {},
  executionErrorById: {},
  lastFetched: null,
  lastExecutedSceneId: null,
  sceneOrder: [],
  sceneOrderLoaded: false,
  nightLightSceneMap: {},
  nightLightScenesLoaded: false,
  sessionGeneration: 0,
  fetchRequestId: null,
};

export const loadSceneOrder = createAsyncThunk("scenes/loadSceneOrder", async () => {
  try {
    const stored = await window.electronStore.get(SCENE_ORDER_STORAGE_KEY);
    if (Array.isArray(stored)) {
      return stored.filter((value): value is string => typeof value === "string");
    }
  } catch (error) {
    console.error("Failed to load scene order from store:", error);
  }
  return [];
});

export const loadNightLightSceneAssignments = createAsyncThunk(
  "scenes/loadNightLightSceneAssignments",
  async () => {
    try {
      const stored = await window.electronStore.get(NIGHT_LIGHT_SCENE_STORAGE_KEY);
      if (stored && typeof stored === "object") {
        const map: Record<string, string> = {};
        Object.entries(stored as Record<string, unknown>).forEach(([deviceId, sceneId]) => {
          if (typeof deviceId === "string" && typeof sceneId === "string") {
            map[deviceId] = sceneId;
          }
        });
        return map;
      }
    } catch (error) {
      console.error("Failed to load night-light scene assignments:", error);
    }
    return {};
  }
);

export const fetchScenes = createAsyncThunk("scenes/fetchScenes", async (_options: { force?: boolean } | undefined, { getState, rejectWithValue }) => {
  const { settings, scenes: sceneState } = getState() as RootState;
  const sessionGeneration = sceneState.sessionGeneration;
  if (!isMockMode) {
    if (!settings.isTokenValidated) {
      return rejectWithValue("API credentials are not set or not validated. Please check settings.");
    }
  }

  try {
    const scenes = await switchBotApi.getScenes();
    return { scenes, sessionGeneration };
  } catch (error: any) {
    return rejectWithValue(error.message || "Failed to fetch scenes");
  }
}, {
  condition: (options, { getState }) => {
    const { scenes, settings } = getState() as RootState;
    return !scenes.isLoading && (!!options?.force || scenes.lastFetched === null) && (isMockMode || settings.isTokenValidated);
  },
});

export const executeScene = createAsyncThunk(
  "scenes/executeScene",
  async (sceneId: string, { getState, rejectWithValue }) => {
    const { settings, scenes } = getState() as RootState;
    const sessionGeneration = scenes.sessionGeneration;
    if (!isMockMode) {
      if (!settings.isTokenValidated) {
      return rejectWithValue({ sceneId, error: "API credentials are not set or not validated. Please check settings.", sessionGeneration });
      }
    }

    try {
      await switchBotApi.executeScene(sceneId);
      return { sceneId, sessionGeneration };
    } catch (error: any) {
      return rejectWithValue({ sceneId, error: error.message || "Failed to execute scene", sessionGeneration });
    }
  },
  {
    condition: (sceneId, { getState }) => !(getState() as RootState).scenes.executingById[sceneId],
  }
);

const scenesSlice = createSlice({
  name: "scenes",
  initialState,
  reducers: {
    clearSceneErrors: (state) => {
      state.error = null;
      state.executionErrorById = {};
    },
    clearSceneExecutionError: (state, action: PayloadAction<string>) => {
      delete state.executionErrorById[action.payload];
    },
    consumeLastExecutedScene: (state, action: PayloadAction<string>) => {
      if (state.lastExecutedSceneId === action.payload) state.lastExecutedSceneId = null;
    },
    clearScenesState: (state) => ({
      ...initialState,
      sessionGeneration: state.sessionGeneration + 1,
      nightLightSceneMap: { ...state.nightLightSceneMap },
      nightLightScenesLoaded: state.nightLightScenesLoaded,
      sceneOrder: [...state.sceneOrder],
      sceneOrderLoaded: state.sceneOrderLoaded,
    }),
    setSceneOrder: (state, action: PayloadAction<string[]>) => {
      const nextOrder = [...action.payload];
      state.sceneOrder = nextOrder;
      state.sceneOrderLoaded = true;
      persistSceneOrder(nextOrder);
    },
    setNightLightSceneForDevice: (state, action: PayloadAction<{ deviceId: string; sceneId: string | null }>) => {
      const { deviceId, sceneId } = action.payload;
      if (sceneId) {
        state.nightLightSceneMap[deviceId] = sceneId;
      } else {
        delete state.nightLightSceneMap[deviceId];
      }
      persistNightLightScenes({ ...state.nightLightSceneMap });
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(sessionChanged, (state) => {
        state.sessionGeneration += 1;
        state.scenes = [];
        state.isLoading = false;
        state.error = null;
        state.fetchRequestId = null;
        state.lastFetched = null;
        state.executingById = {};
        state.executionErrorById = {};
        state.lastExecutedSceneId = null;
      })
      .addCase(fetchScenes.pending, (state, action) => {
        state.isLoading = true;
        state.error = null;
        state.fetchRequestId = action.meta.requestId;
      })
      .addCase(fetchScenes.fulfilled, (state, action) => {
        if (action.payload.sessionGeneration !== state.sessionGeneration || state.fetchRequestId !== action.meta.requestId) return;
        state.scenes = action.payload.scenes;
        state.isLoading = false;
        state.error = null;
        state.lastFetched = Date.now();
        state.fetchRequestId = null;
      })
      .addCase(fetchScenes.rejected, (state, action) => {
        if (state.fetchRequestId !== action.meta.requestId) return;
        state.isLoading = false;
        state.error = (action.payload as string) || action.error.message || "Failed to fetch scenes";
        state.fetchRequestId = null;
      });

    builder
      .addCase(executeScene.pending, (state, action) => {
        const sceneId = action.meta.arg;
        state.executingById[sceneId] = true;
        delete state.executionErrorById[sceneId];
        state.lastExecutedSceneId = null;
      })
      .addCase(executeScene.fulfilled, (state, action) => {
        if (action.payload.sessionGeneration !== state.sessionGeneration) return;
        const { sceneId } = action.payload;
        delete state.executingById[sceneId];
        delete state.executionErrorById[sceneId];
        state.lastExecutedSceneId = sceneId;
      })
      .addCase(executeScene.rejected, (state, action) => {
        const payload = action.payload as { sceneId?: string; error?: string; sessionGeneration?: number } | undefined;
        if (payload?.sessionGeneration !== undefined && payload.sessionGeneration !== state.sessionGeneration) return;
        const sceneId = payload?.sceneId ?? action.meta.arg;
        const errorMessage = payload?.error || action.error.message || "Failed to execute scene";

        if (sceneId) {
          delete state.executingById[sceneId];
          state.executionErrorById[sceneId] = errorMessage;
        }
        state.lastExecutedSceneId = null;
      });

    builder
      .addCase(loadSceneOrder.fulfilled, (state, action: PayloadAction<string[]>) => {
        state.sceneOrderLoaded = true;
        state.sceneOrder = action.payload;
      })
      .addCase(loadSceneOrder.rejected, (state) => {
        state.sceneOrderLoaded = true;
      })
      .addCase(loadNightLightSceneAssignments.fulfilled, (state, action: PayloadAction<Record<string, string>>) => {
        state.nightLightScenesLoaded = true;
        state.nightLightSceneMap = action.payload;
      })
      .addCase(loadNightLightSceneAssignments.rejected, (state) => {
        state.nightLightScenesLoaded = true;
      });
  },
});

export const {
  clearSceneErrors,
  clearSceneExecutionError,
  consumeLastExecutedScene,
  clearScenesState,
  setSceneOrder,
  setNightLightSceneForDevice
} = scenesSlice.actions;

export const selectScenes = (state: RootState) => state.scenes.scenes;
export const selectScenesLoading = (state: RootState) => state.scenes.isLoading;
export const selectScenesError = (state: RootState) => state.scenes.error;
export const selectSceneIsExecuting = (state: RootState, sceneId: string) => !!state.scenes.executingById[sceneId];
export const selectSceneExecutionError = (state: RootState, sceneId: string) =>
  state.scenes.executionErrorById[sceneId] || null;
export const selectLastExecutedSceneId = (state: RootState) => state.scenes.lastExecutedSceneId;
export const selectSceneOrderLoaded = (state: RootState) => state.scenes.sceneOrderLoaded;
export const selectSceneOrder = (state: RootState) => state.scenes.sceneOrder;
export const selectNightLightSceneForDevice = (state: RootState, deviceId: string) =>
  state.scenes.nightLightSceneMap[deviceId];
export const selectNightLightScenesLoaded = (state: RootState) => state.scenes.nightLightScenesLoaded;

export default scenesSlice.reducer;
