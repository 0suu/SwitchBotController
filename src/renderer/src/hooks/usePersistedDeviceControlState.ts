import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { getDeviceControlDraftStorageKey } from "../components/device-controls/utils";

const DEFAULT_DEBOUNCE_MS = 250;

// A screen can remount before its predecessor's IPC write completes.
type Submission = { value: unknown; failed?: boolean };
const pendingDrafts = new Map<string, Submission & { done: Promise<void>; retry: boolean }>();
// The next screen renders before the previous one flushes its debounced edit.
const draftPreviews = new Map<string, unknown>();
// A user can also edit and leave before the initial read finishes.
const finishingLoads = new Map<string, Promise<void>>();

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
  draftPreviews.get(key) ?? pendingDrafts.get(key)?.value;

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
  const [restored, setRestored] = useState<{ key: string; failed: boolean } | null>(null);
  const loadedKey = restored?.failed ? null : restored?.key;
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
        if (!success && draftPreviews.get(key) === value) draftPreviews.delete(key);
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
    setRestored(null);
    const updates: Array<SetStateAction<T>> = [];
    pendingUpdatesRef.current = enabled && persist ? updates : null;
    const defaults = defaultValueRef.current;
    const preview = enabled && persist ? getPreview(storageKey) : undefined;
    latestStateRef.current = resolveInitialValue(preview, defaults);
    setState(latestStateRef.current);

    if (!enabled) return;

    if (!persist) {
      lastSubmittedRef.current = { value: defaults };
      draftPreviews.delete(storageKey);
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
      if (finishing) await finishing;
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
        if (!cancelled) {
          pendingUpdatesRef.current = null;
          setRestored({ key: storageKey, failed: true });
        }
        return;
      }

      const persistedValue = resolveInitialValue(storedValue, defaults);
      let nextValue = persistedValue;
      for (const update of updates) {
        nextValue = typeof update === "function"
          ? (update as (previous: T) => T)(nextValue)
          : update;
      }
      if (pending && updates.length) pending.retry = isEqualValue(pending.value, nextValue);
      if (cancelled) {
        if (!updates.length) return;
        // Merge restored fields into this preview only while it still belongs to this screen.
        if (draftPreviews.get(storageKey) === latestStateRef.current) draftPreviews.set(storageKey, nextValue);
        if (!isEqualValue(nextValue, persistedValue)) enqueuePersist(storageKey, nextValue);
        return;
      }
      if (updates.length || needsMigration) draftPreviews.set(storageKey, nextValue);
      else if (!pending) draftPreviews.delete(storageKey);
      updates.length = 0;
      pendingUpdatesRef.current = null;
      latestStateRef.current = nextValue;
      lastSubmittedRef.current = pending ?? { value: needsMigration ? undefined : persistedValue };
      loaded = true;
      setRestored({ key: storageKey, failed: false });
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
      finishingLoads.set(storageKey, load);
      void load.finally(() => {
        if (finishingLoads.get(storageKey) === load) finishingLoads.delete(storageKey);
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
    if (enabled && persist) {
      draftPreviews.set(storageKey, nextValue);
      if (pending) pending.retry = isEqualValue(pending.value, nextValue);
    }
    latestStateRef.current = nextValue;
    setState(nextValue);
  }, [enabled, persist, storageKey]);

  // A button that uses the saved parameter must not send a temporary default.
  const loading = enabled && persist && restored?.key !== storageKey;
  const failed = restored?.key === storageKey && restored.failed;
  return [state, updateState, { loading, failed }] as const;
};
