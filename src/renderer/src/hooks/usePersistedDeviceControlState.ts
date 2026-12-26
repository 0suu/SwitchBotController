import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { getDeviceControlDraftStorageKey } from "../components/device-controls/utils";

const DEFAULT_DEBOUNCE_MS = 250;

// A screen can remount before its predecessor's IPC write completes.
const pendingDrafts = new Map<string, { value: unknown; done: Promise<boolean> }>();

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const resolveInitialValue = <T,>(storedValue: unknown, defaultValue: T): T => {
  if (storedValue === undefined) {
    return defaultValue;
  }

  if (isPlainObject(defaultValue)) {
    if (!isPlainObject(storedValue)) {
      return defaultValue;
    }
    return { ...defaultValue, ...storedValue } as T;
  }

  return storedValue as T;
};

const isEqualValue = (left: unknown, right: unknown) =>
  JSON.stringify(left) === JSON.stringify(right);

const persistDeviceControlState = async <T,>(storageKey: string, value: T) => {
  try {
    const result = await window.electronStore.set(storageKey, value);
    if (result && !result.success) {
      console.error(
        `Failed to persist device control draft for ${storageKey}:`,
        result.error || "Unknown error"
      );
      return false;
    }
    return true;
  } catch (error) {
    console.error(`Failed to persist device control draft for ${storageKey}:`, error);
    return false;
  }
};

export const usePersistedDeviceControlState = <T,>(
  deviceId: string,
  namespace: string,
  defaultValue: T,
  options?: {
    debounceMs?: number;
    persist?: boolean;
    enabled?: boolean;
    legacyState?: { namespace: string; migrate: (storedValue: unknown) => Partial<T> };
  }
) => {
  const debounceMs = options?.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  const persist = options?.persist !== false;
  const enabled = options?.enabled !== false;
  const legacyState = options?.legacyState;
  const legacyStateRef = useRef(legacyState);
  legacyStateRef.current = legacyState;
  const storageKey = getDeviceControlDraftStorageKey(deviceId, namespace);
  const defaultValueRef = useRef(defaultValue);
  const latestStateRef = useRef(defaultValue);
  const lastPersistedRef = useRef<unknown>(defaultValue);
  const hydratedRef = useRef(false);
  const storageKeyRef = useRef(storageKey);
  const pendingUpdatesRef = useRef<Array<SetStateAction<T>>>([]);
  const [state, setState] = useState<T>(defaultValue);

  defaultValueRef.current = defaultValue;
  latestStateRef.current = state;
  storageKeyRef.current = storageKey;

  const hasChanges = useCallback((key: string) =>
    !isEqualValue(latestStateRef.current, pendingDrafts.get(key)?.value ?? lastPersistedRef.current), []);

  const enqueuePersist = useCallback((key: string, value: T) => {
    const previous = pendingDrafts.get(key);
    const done = (previous?.done ?? Promise.resolve()).then(() => persistDeviceControlState(key, value));
    const pending = { value, done };
    pendingDrafts.set(key, pending);
    void done.then(success => {
      if (success && storageKeyRef.current === key) lastPersistedRef.current = value;
      if (pendingDrafts.get(key) === pending) pendingDrafts.delete(key);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    hydratedRef.current = false;
    pendingUpdatesRef.current = [];
    setState(defaultValueRef.current);

    if (!enabled) {
      return () => {
        cancelled = true;
      };
    }

    if (!persist) {
      hydratedRef.current = true;
      lastPersistedRef.current = defaultValueRef.current;
      // Clear drafts written by older app versions for sensitive commands.
      const clearDraft = async () => {
        try {
          await pendingDrafts.get(storageKey)?.done;
          const result = await window.electronStore.delete(storageKey);
          if (result && !result.success) {
            console.error(
              `Failed to clear device control draft for ${storageKey}:`,
              result.error || "Unknown error"
            );
          }
        } catch (error) {
          console.error(`Failed to clear device control draft for ${storageKey}:`, error);
        }
      };
      void clearDraft();
      return;
    }

    const loadPersistedState = async () => {
      try {
        let storedValue = pendingDrafts.get(storageKey)?.value ?? await window.electronStore.get(storageKey);
        if (cancelled) return;
        let needsMigration = false;
        const migration = legacyStateRef.current;
        if (storedValue === undefined && migration) {
          const legacyKey = getDeviceControlDraftStorageKey(deviceId, migration.namespace);
          const legacyValue = await window.electronStore.get(legacyKey);
          if (cancelled) return;
          if (legacyValue !== undefined) {
            storedValue = migration.migrate(legacyValue);
            needsMigration = isPlainObject(storedValue) && Object.keys(storedValue).length > 0;
          }
        }
        const persistedValue = resolveInitialValue(storedValue, defaultValueRef.current);
        let nextValue = persistedValue;
        for (const update of pendingUpdatesRef.current) {
          nextValue = typeof update === "function"
            ? (update as (previous: T) => T)(nextValue)
            : update;
        }
        pendingUpdatesRef.current = [];
        latestStateRef.current = nextValue;
        lastPersistedRef.current = needsMigration ? undefined : persistedValue;
        hydratedRef.current = true;
        setState(nextValue);
      } catch (error) {
        console.error(`Failed to load device control draft for ${storageKey}:`, error);
        if (cancelled) return;
        let fallbackValue = defaultValueRef.current;
        for (const update of pendingUpdatesRef.current) {
          fallbackValue = typeof update === "function"
            ? (update as (previous: T) => T)(fallbackValue)
            : update;
        }
        pendingUpdatesRef.current = [];
        latestStateRef.current = fallbackValue;
        lastPersistedRef.current = defaultValueRef.current;
        hydratedRef.current = true;
        setState(fallbackValue);
      }
    };

    void loadPersistedState();

    return () => {
      cancelled = true;
    };
  }, [enabled, legacyState?.namespace, persist, storageKey]);

  useEffect(() => {
    if (!enabled || !persist || !hydratedRef.current) return undefined;
    if (!hasChanges(storageKey)) return;

    const timeoutId = window.setTimeout(() => {
      const valueToPersist = latestStateRef.current;
      enqueuePersist(storageKey, valueToPersist);
    }, debounceMs);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [debounceMs, enabled, enqueuePersist, hasChanges, persist, state, storageKey]);

  useEffect(() => {
    return () => {
      if (!enabled || !persist || !hydratedRef.current) return;
      if (hasChanges(storageKey)) enqueuePersist(storageKey, latestStateRef.current);
    };
  }, [enabled, enqueuePersist, hasChanges, persist, storageKey]);

  const updateState = useCallback<Dispatch<SetStateAction<T>>>((update) => {
    if (!hydratedRef.current) {
      pendingUpdatesRef.current.push(update);
    }
    const nextValue = typeof update === "function"
      ? (update as (previous: T) => T)(latestStateRef.current)
      : update;
    latestStateRef.current = nextValue;
    setState(nextValue);
  }, []);

  return [state, updateState] as const;
};
