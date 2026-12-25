import { isDeviceList, type ApiReply } from "../api/responses";

export interface Credentials {
  token: string;
  secret: string;
}

interface Config {
  apiToken?: string;
  apiSecret?: string;
  protectedCredentials?: string;
}
interface Protection {
  available(): Promise<boolean>;
  encrypt(value: string): Promise<Buffer>;
  decrypt(value: Buffer): Promise<{ result: string; shouldReEncrypt: boolean }>;
}

export function createCredentialStore(store: { store: Config }, protection: Protection) {
  let generation = 0;
  let cached: Credentials | undefined;

  async function persist(value: Credentials | null, request: number) {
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
    if (encrypted) next.protectedCredentials = encrypted;
    store.store = next;
    cached = value ?? undefined;
  }

  async function read(): Promise<Credentials | undefined> {
    if (cached) return cached;
    const request = generation;
    const config = store.store;
    if (config.protectedCredentials) {
      const decrypted = await protection.decrypt(Buffer.from(config.protectedCredentials, "base64"));
      const value = JSON.parse(decrypted.result);
      if (!value?.token || !value?.secret) throw new Error("Invalid saved credentials");
      if (request !== generation) throw new Error("Request superseded");
      if (decrypted.shouldReEncrypt) await persist(value, request);
      else cached = value;
    } else if (config.apiToken && config.apiSecret) {
      await persist({ token: config.apiToken, secret: config.apiSecret }, request);
    }
    return cached;
  }

  return {
    read,
    has() {
      const config = store.store;
      return Boolean(config.protectedCredentials || config.apiToken || config.apiSecret);
    },
    clear() {
      return persist(null, ++generation);
    },
    async validate(candidate: Credentials, list: (value: Credentials) => Promise<ApiReply>): Promise<ApiReply> {
      const request = ++generation;
      const value = { token: candidate.token.trim(), secret: candidate.secret.trim() };
      if (!value.token || !value.secret) return { success: false, error: "Token and Secret cannot be empty." };
      const reply = await list(value);
      if (generation !== request) return { success: false, error: "Request superseded" };
      if (!reply.success || reply.data?.statusCode !== 100) return reply;
      if (!isDeviceList(reply.data.body)) return { success: false, error: "Invalid device list" };
      await persist(value, request);
      return reply;
    },
  };
}
