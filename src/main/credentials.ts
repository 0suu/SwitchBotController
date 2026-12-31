import { isDeviceList, type ApiReply } from "../api/responses";

export interface Credentials {
  token: string;
  secret: string;
}

const nonBlankString = (value: unknown): value is string =>
  typeof value === "string" && value.trim() !== "";

export const hasCredentialValue = (value: unknown) =>
  value !== undefined && !(typeof value === "string" && value.trim() === "");

function parseCredentials(value: unknown): Credentials {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("Invalid saved credentials");
  }
  const { token, secret } = value as Record<string, unknown>;
  if (!nonBlankString(token) || !nonBlankString(secret)) {
    throw new Error("Invalid saved credentials");
  }
  return { token: token.trim(), secret: secret.trim() };
}

interface Config {
  apiToken?: string;
  apiSecret?: string;
  protectedCredentials?: string;
  importLegacyCredentials?: boolean;
}
export type CredentialStatus = "none" | "incomplete" | "unavailable" | "ready";

class CredentialAccessError extends Error {}

function accessFailed(cause: unknown): never {
  throw new CredentialAccessError("Cannot access saved credentials", { cause });
}

export function readLegacyCredentialConfig(readFile: () => string): Record<string, unknown> | undefined {
  let text: string;
  try {
    text = readFile();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return undefined;
    throw error;
  }
  let config: unknown;
  try {
    config = JSON.parse(text);
  } catch {
    throw new Error("Invalid legacy settings");
  }
  if (!config || typeof config !== "object" || Array.isArray(config)) {
    throw new Error("Invalid legacy settings");
  }
  return config as Record<string, unknown>;
}

interface LegacyCredentialStore {
  read?(): Record<string, unknown> | undefined;
  has(): boolean;
  clear(): void;
}

interface Protection {
  available(): Promise<boolean>;
  encrypt(value: string): Promise<Buffer>;
  decrypt(value: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }>;
}

export function createCredentialStore(
  store: { store: Config },
  protection: Protection,
  legacy?: LegacyCredentialStore,
) {
  let generation = 0;
  let cached: Credentials | undefined;
  let clearFailed = false;

  async function persist(value: Credentials | null, request: number, replacing = false) {
    let encrypted: string | undefined;
    if (value) {
      if (!await protection.available()) throw new Error("OS credential protection unavailable");
      encrypted = (await protection.encrypt(JSON.stringify(value))).toString("base64");
    }
    if (request !== generation) throw new Error("Request superseded");
    // Take the snapshot after encryption to retain concurrent preference changes.
    const next = { ...store.store };
    delete next.apiToken;
    delete next.apiSecret;
    delete next.protectedCredentials;
    delete next.importLegacyCredentials;
    if (encrypted) next.protectedCredentials = encrypted;
    store.store = next;
    // A read can have started during validation, before the replacement was committed.
    if (replacing) generation++;
    clearFailed = false;
    cached = value ?? undefined;
  }

  async function read(): Promise<Credentials | undefined> {
    if (clearFailed) throw new Error("Credential removal incomplete");
    if (cached) return cached;
    const request = generation;
    const config = store.store;
    if (config.protectedCredentials !== undefined) {
      if (typeof config.protectedCredentials !== "string" || !config.protectedCredentials.trim()) {
        throw new Error("Invalid saved credentials");
      }
      const decrypted = await protection.decrypt(Buffer.from(config.protectedCredentials, "base64")).catch(accessFailed);
      const value = parseCredentials(JSON.parse(decrypted.result));
      if (request !== generation) throw new Error("Request superseded");
      if (decrypted.shouldReEncrypt) {
        try {
          await persist(value, request);
        } catch (error) {
          if (request !== generation) throw error;
          // A readable credential remains usable for this session if only migration fails.
          cached = value;
        }
      } else cached = value;
    } else {
      const source = config.importLegacyCredentials === true ? legacy?.read?.() : config;
      if (config.importLegacyCredentials === true || hasCredentialValue(config.apiToken) || hasCredentialValue(config.apiSecret)) {
        const value = parseCredentials({ token: source?.apiToken, secret: source?.apiSecret });
        await persist(value, request).catch(accessFailed);
      }
    }
    return cached;
  }

  async function validateAndPersist(candidate: Credentials, list: (value: Credentials) => Promise<ApiReply>): Promise<ApiReply> {
    const request = ++generation;
    const value = { token: candidate.token.trim(), secret: candidate.secret.trim() };
    if (!value.token || !value.secret) return { success: false, error: "Token and Secret cannot be empty." };
    const reply = await list(value);
    if (generation !== request) return { success: false, error: "Request superseded" };
    if (!reply.success || reply.data?.statusCode !== 100) return reply;
    if (!isDeviceList(reply.data.body)) return { success: false, error: "Invalid device list" };
    await persist(value, request, true);
    return reply;
  }

  let validationFinished = Promise.resolve();
  async function status(): Promise<CredentialStatus> {
    await validationFinished;
    const request = generation;
    try {
      if (await read()) return "ready";
      return legacy?.has() ? "incomplete" : "none";
    } catch (error) {
      if (request !== generation) return status();
      if (error instanceof CredentialAccessError) return "unavailable";
      // Unreadable settings still need an option to clear or replace credentials.
      return "incomplete";
    }
  }

  function has() {
    if (cached) return true;
    const config = store.store;
    if (config.importLegacyCredentials === true || config.protectedCredentials !== undefined || hasCredentialValue(config.apiToken) || hasCredentialValue(config.apiSecret)) {
      return true;
    }
    try {
      return legacy?.has() ?? false;
    } catch {
      return true;
    }
  }

  return {
    read,
    status,
    has,
    async clear() {
      const request = ++generation;
      let failed = false;
      try {
        await persist(null, request);
      } catch {
        // A renderer reload must not reconnect using the pair the user just removed.
        if (request === generation) {
          cached = undefined;
          clearFailed = true;
        }
        failed = true;
      }
      // Old v1.1 settings are only touched after the user explicitly clears credentials.
      try {
        legacy?.clear();
      } catch {
        failed = true;
      }
      if (failed) throw new Error("Cannot clear all saved credentials");
    },
    validate(candidate: Credentials, list: (value: Credentials) => Promise<ApiReply>) {
      const result = validateAndPersist(candidate, list);
      // A new renderer must see the account that was actually saved, even after a failed switch.
      validationFinished = result.then(() => undefined, () => undefined);
      return result;
    },
  };
}
