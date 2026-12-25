import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { getDeviceControlDraftStorageKey } from "../components/device-controls/utils";

const DEFAULT_DEBOUNCE_MS = 250;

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
  options?: { debounceMs?: number; persist?: boolean; enabled?: boolean }
) => {
  const debounceMs = options?.debounceMs ?? DEFAULT_DEBOUNCE_MS;
  const persist = options?.persist !== false;
  const enabled = options?.enabled !== false;
  const storageKey = getDeviceControlDraftStorageKey(deviceId, namespace);
  const defaultValueRef = useRef(defaultValue);
  const latestStateRef = useRef(defaultValue);
  const lastPersistedRef = useRef<unknown>(defaultValue);
  const hydratedRef = useRef(false);
  const storageKeyRef = useRef(storageKey);
  const pendingUpdatesRef = useRef<Array<SetStateAction<T>>>([]);
  const persistQueueRef = useRef<Promise<void>>(Promise.resolve());
  const [state, setState] = useState<T>(defaultValue);

  defaultValueRef.current = defaultValue;
  latestStateRef.current = state;
  storageKeyRef.current = storageKey;

  const enqueuePersist = useCallback((key: string, value: T) => {
    persistQueueRef.current = persistQueueRef.current
      .catch(() => undefined)
      .then(async () => {
        const succeeded = await persistDeviceControlState(key, value);
        if (succeeded && storageKeyRef.current === key) {
          lastPersistedRef.current = value;
        }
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
      persistQueueRef.current = persistQueueRef.current
        .catch(() => undefined)
        .then(async () => {
          try {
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
        });
      return () => {
        cancelled = true;
      };
    }

    const loadPersistedState = async () => {
      try {
        const storedValue = await window.electronStore.get(storageKey);
        if (cancelled) return;
        const persistedValue = resolveInitialValue(storedValue, defaultValueRef.current);
        let nextValue = persistedValue;
        for (const update of pendingUpdatesRef.current) {
          nextValue = typeof update === "function"
            ? (update as (previous: T) => T)(nextValue)
            : update;
        }
        pendingUpdatesRef.current = [];
        latestStateRef.current = nextValue;
        lastPersistedRef.current = persistedValue;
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
  }, [enabled, persist, storageKey]);

  useEffect(() => {
    if (!enabled || !persist || !hydratedRef.current) return undefined;
    if (isEqualValue(latestStateRef.current, lastPersistedRef.current)) {
      return undefined;
    }

    const timeoutId = window.setTimeout(() => {
      const valueToPersist = latestStateRef.current;
      enqueuePersist(storageKey, valueToPersist);
    }, debounceMs);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [debounceMs, enabled, enqueuePersist, persist, state, storageKey]);

  useEffect(() => {
    const keyAtMount = storageKey;
    return () => {
      if (!enabled || !persist || !hydratedRef.current) return;
      if (isEqualValue(latestStateRef.current, lastPersistedRef.current)) return;
      const valueToPersist = latestStateRef.current;
      enqueuePersist(keyAtMount, valueToPersist);
    };
  }, [enabled, enqueuePersist, persist, storageKey]);

  const updateState = useCallback<Dispatch<SetStateAction<T>>>((update) => {
    if (!hydratedRef.current) {
      pendingUpdatesRef.current.push(update);
    }
    setState((current) => {
      const nextValue = typeof update === "function"
        ? (update as (previous: T) => T)(current)
        : update;
      latestStateRef.current = nextValue;
      return nextValue;
    });
  }, []);

  return [state, updateState] as const;
};
