import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { getDeviceControlDraftStorageKey } from "../components/device-controls/utils";

const DEFAULT_DEBOUNCE_MS = 250;

// A screen can remount before its predecessor's IPC write completes.
type Submission = { value: unknown; failed?: boolean };
const pendingDrafts = new Map<string, Submission & { done: Promise<void>; retry: boolean }>();
// Bridge a completed write and the next screen's read. Never substitute it for the read.
const savedPreviews = new Map<string, unknown>();
// A user can also edit and leave before the initial read finishes.
const finishingLoads = new Map<string, { value: unknown; done: Promise<void> }>();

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

const getPreview = (key: string) =>
  finishingLoads.get(key)?.value ?? pendingDrafts.get(key)?.value ?? savedPreviews.get(key);

const isEqualValue = (left: unknown, right: unknown) =>
  JSON.stringify(left) === JSON.stringify(right);

// A failed IPC read does not mean the user has no stored values.
const readDraft = (key: string) => window.electronStore.get(key).catch(() => window.electronStore.get(key));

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
  const [state, setState] = useState<T>(() =>
    enabled && persist ? resolveInitialValue(getPreview(storageKey), defaultValue) : defaultValue
  );
  const latestStateRef = useRef(state);
  const lastSubmittedRef = useRef<Submission>({ value: defaultValue });
  const [loadedKey, setLoadedKey] = useState<string | null>(null);
  const storageKeyRef = useRef(storageKey);
  const pendingUpdatesRef = useRef<Array<SetStateAction<T>> | null>(null);
  defaultValueRef.current = defaultValue;
  latestStateRef.current = state;
  storageKeyRef.current = storageKey;

  const hasChanges = useCallback((key: string) =>
    !isEqualValue(latestStateRef.current, pendingDrafts.get(key)?.value ?? lastSubmittedRef.current.value), []);

  const enqueuePersist = useCallback((key: string, value: T) => {
    const previous = pendingDrafts.get(key);
    const done = (previous?.done ?? Promise.resolve()).then(async () => {
      let success = await persistDeviceControlState(key, value);
      if (!success && pending.retry && pendingDrafts.get(key) === pending) {
        success = await persistDeviceControlState(key, value);
      }
      if (pendingDrafts.get(key) === pending) {
        pending.failed = !success;
        if (success) savedPreviews.set(key, value);
        pendingDrafts.delete(key);
      }
    });
    const pending = { value, done, retry: true, failed: false };
    if (storageKeyRef.current === key) lastSubmittedRef.current = pending;
    pendingDrafts.set(key, pending);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let loaded = false;
    setLoadedKey(null);
    const updates: Array<SetStateAction<T>> = [];
    pendingUpdatesRef.current = enabled && persist ? updates : null;
    const defaults = defaultValueRef.current;
    const preview = enabled && persist ? getPreview(storageKey) : undefined;
    latestStateRef.current = resolveInitialValue(preview, defaults);
    setState(latestStateRef.current);

    if (!enabled) return;

    if (!persist) {
      lastSubmittedRef.current = { value: defaults };
      savedPreviews.delete(storageKey);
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

    const migration = legacyStateRef.current;
    const loadPersistedState = async () => {
      const finishing = finishingLoads.get(storageKey);
      if (finishing) await finishing.done;
      const pending = pendingDrafts.get(storageKey);
      let storedValue: unknown;
      let needsMigration = false;
      try {
        storedValue = pending ? pending.value : await readDraft(storageKey);
        if (cancelled && !updates.length) return;
        if (storedValue === undefined && migration) {
          const legacyKey = getDeviceControlDraftStorageKey(deviceId, migration.namespace);
          const legacyValue = await readDraft(legacyKey);
          if (legacyValue !== undefined) {
            storedValue = migration.migrate(legacyValue);
            needsMigration = isPlainObject(storedValue) && Object.keys(storedValue).length > 0;
          }
        }
      } catch (error) {
        console.error(`Failed to load device control draft for ${storageKey}:`, error);
        // Keep edits in memory, but never overwrite fields we could not read.
        if (!cancelled) pendingUpdatesRef.current = null;
        return;
      }

      savedPreviews.delete(storageKey);
      const persistedValue = resolveInitialValue(storedValue, defaults);
      let nextValue = persistedValue;
      for (const update of updates) {
        nextValue = typeof update === "function"
          ? (update as (previous: T) => T)(nextValue)
          : update;
      }
      if (pending && updates.length) pending.retry = isEqualValue(pending.value, nextValue);
      if (cancelled) {
        if (updates.length && !isEqualValue(nextValue, persistedValue)) enqueuePersist(storageKey, nextValue);
        return;
      }
      updates.length = 0;
      pendingUpdatesRef.current = null;
      latestStateRef.current = nextValue;
      lastSubmittedRef.current = pending ?? { value: needsMigration ? undefined : persistedValue };
      loaded = true;
      setLoadedKey(storageKey);
      setState(nextValue);
    };

    const load = loadPersistedState();
    return () => {
      cancelled = true;
      if (loaded) {
        if (hasChanges(storageKey)) enqueuePersist(storageKey, latestStateRef.current);
        return;
      }
      if (!updates.length) return;
      const finishing = { value: latestStateRef.current, done: load };
      finishingLoads.set(storageKey, finishing);
      void load.finally(() => {
        if (finishingLoads.get(storageKey) === finishing) finishingLoads.delete(storageKey);
      });
    };
  }, [deviceId, enabled, enqueuePersist, hasChanges, legacyState?.namespace, persist, storageKey]);

  useEffect(() => {
    if (!enabled || !persist || loadedKey !== storageKey) return;
    if (!hasChanges(storageKey)) return;

    const timeoutId = window.setTimeout(() => {
      const valueToPersist = latestStateRef.current;
      enqueuePersist(storageKey, valueToPersist);
    }, debounceMs);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [debounceMs, enabled, enqueuePersist, hasChanges, loadedKey, persist, state, storageKey]);

  const updateState = useCallback<Dispatch<SetStateAction<T>>>((update) => {
    pendingUpdatesRef.current?.push(update);
    const nextValue = typeof update === "function"
      ? (update as (previous: T) => T)(latestStateRef.current)
      : update;
    const pending = pendingDrafts.get(storageKey);
    // A new edit may deliberately select a value whose last write failed.
    if (lastSubmittedRef.current.failed) lastSubmittedRef.current = { value: undefined };
    if (pending && enabled && persist) pending.retry = isEqualValue(pending.value, nextValue);
    latestStateRef.current = nextValue;
    setState(nextValue);
  }, [enabled, persist, storageKey]);

  return [state, updateState] as const;
};
