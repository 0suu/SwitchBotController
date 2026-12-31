/** @jest-environment node */
import { createCredentialStore, readLegacyCredentialConfig } from "../credentials";

const protect = {
  available: async () => true,
  encrypt: async (value: string) => Buffer.from(value),
  decrypt: async (value: Buffer) => ({ result: value.toString(), shouldReEncrypt: false }),
};
const legacy = { apiToken: "old", apiSecret: "secret", theme: "light" };
const candidate = { token: "new", secret: "test" };
const validated = { success: true, data: { statusCode: 100, body: { deviceList: [] } } };

it("treats only ENOENT as a missing legacy config and surfaces access errors", () => {
  const missing = Object.assign(new Error("missing"), { code: "ENOENT" });
  const denied = Object.assign(new Error("permission denied"), { code: "EACCES" });
  expect(readLegacyCredentialConfig(() => { throw missing; })).toBeUndefined();
  expect(() => readLegacyCredentialConfig(() => { throw denied; })).toThrow(denied);
  expect(() => readLegacyCredentialConfig(() => "{broken")).toThrow("Invalid legacy settings");
});

it("migrates the pair atomically and reads back protected values", async () => {
  const disk = { store: { ...legacy } };
  const vault = createCredentialStore(disk, protect);
  expect(await vault.read()).toEqual({ token: "old", secret: "secret" });
  expect(disk.store).toEqual({ theme: "light", protectedCredentials: expect.any(String) });
  expect(await createCredentialStore(disk, protect).read()).toEqual(await vault.read());
  await vault.clear();
  expect(await vault.read()).toBeUndefined();
  expect(disk.store).toEqual({ theme: "light" });
});

it("retries a pending v1.1 import without duplicating plaintext or reviving a cleared account", async () => {
  const disk = { store: { importLegacyCredentials: true, theme: "light" } };
  const old = { has: () => true, read: jest.fn(() => legacy), clear: jest.fn() };
  const recovered = createCredentialStore(disk, { ...protect, available: jest.fn().mockResolvedValueOnce(false).mockResolvedValue(true) }, old);
  expect(await recovered.status()).toBe("unavailable");
  expect(disk.store).toEqual({ importLegacyCredentials: true, theme: "light" });
  expect(await recovered.status()).toBe("ready");
  expect(disk.store).toEqual({ protectedCredentials: expect.any(String), theme: "light" });
  expect(old.clear).not.toHaveBeenCalled();
  await recovered.clear();
  expect(await createCredentialStore(disk, protect, old).read()).toBeUndefined();
  expect(old.read).toHaveBeenCalledTimes(2);
});

it("preserves the legacy config when protection is unavailable", async () => {
  const disk = { store: { ...legacy } };
  await expect(createCredentialStore(disk, { ...protect, available: async () => false }).read()).rejects.toThrow();
  expect(disk.store).toEqual(legacy);
});

it("never persists an unverified or malformed response", async () => {
  const disk = { store: { ...legacy } };
  const vault = createCredentialStore(disk, protect);
  for (const reply of [{ success: false }, { success: true, data: { statusCode: 190, body: {} } },
    { success: true, data: { statusCode: 100, body: {} } }]) {
    await vault.validate(candidate, async () => reply);
    expect(disk.store).toEqual(legacy);
  }
});

it("a late successful validation cannot undo clear or a newer replacement", async () => {
  const disk = { store: { ...legacy } };
  const vault = createCredentialStore(disk, protect);
  const slow = vault.validate(candidate, async () => validated);
  await vault.clear();
  expect((await slow).success).toBe(false);
  expect(vault.has()).toBe(false);
  const first = vault.validate(candidate, async () => validated);
  const second = vault.validate({ ...candidate, token: "latest" }, async () => validated);
  expect((await first).success).toBe(false);
  expect((await second).success).toBe(true);
  expect((await vault.read())?.token).toBe("latest");
});

it("does not update the cached credential pair if config replacement fails", async () => {
  let fail = false;
  const disk = {
    get store() { return { ...legacy }; },
    set store(_value) { if (fail) throw new Error("disk full"); },
  };
  const vault = createCredentialStore(disk, protect);
  await vault.read();
  fail = true;
  await expect(vault.validate(candidate, async () => validated)).rejects.toThrow("disk full");
  expect((await vault.read())?.token).toBe("old");
});


it("exposes incomplete credentials for clearing, and clears only the legacy credential fields", async () => {
  let legacyStore: Record<string, unknown> = { apiToken: "old-token", apiSecret: "old-secret", theme: "light" };
  const legacy = {
    has: () => Boolean(legacyStore.apiToken || legacyStore.apiSecret),
    clear: () => {
      const next = { ...legacyStore };
      delete next.apiToken;
      delete next.apiSecret;
      legacyStore = next;
    },
  };
  const disk: { store: { theme: string; apiToken?: string; apiSecret?: string; protectedCredentials?: string } } = { store: { theme: "dark" } };
  const vault = createCredentialStore(disk, protect, legacy);
  expect(await vault.status()).toBe("incomplete");
  expect(vault.has()).toBe(true);
  expect(await vault.read()).toBeUndefined();

  await vault.clear();
  expect(await vault.status()).toBe("none");
  expect(vault.has()).toBe(false);
  expect(disk.store).toEqual({ theme: "dark" });
  expect(legacyStore).toEqual({ theme: "light" });
});

it("keeps legacy credentials intact when replacing credentials without clearing", async () => {
  let legacyStore = { apiToken: "old-token", apiSecret: "old-secret", theme: "light" };
  const legacy = {
    has: () => Boolean(legacyStore.apiToken || legacyStore.apiSecret),
    clear: () => { legacyStore = { theme: legacyStore.theme } as typeof legacyStore; },
  };
  const disk = { store: {} as { apiToken?: string; apiSecret?: string; protectedCredentials?: string; theme?: string } };
  const vault = createCredentialStore(disk, protect, legacy);
  await vault.validate(candidate, async () => validated);
  expect(await vault.status()).toBe("ready");
  expect(legacyStore).toEqual({ apiToken: "old-token", apiSecret: "old-secret", theme: "light" });
});

it("uses readable re-encryption values for this session if migration storage fails", async () => {
  const protectedData = Buffer.from(JSON.stringify(candidate)).toString("base64");
  let failWrite = true;
  const disk = {
    get store() { return { protectedCredentials: protectedData, theme: "dark" }; },
    set store(_value: { protectedCredentials?: string; theme?: string }) {
      if (failWrite) throw new Error("disk full");
    },
  };
  const vault = createCredentialStore(disk, {
    ...protect,
    decrypt: async () => ({ result: JSON.stringify(candidate), shouldReEncrypt: true }),
  });

  expect(await vault.read()).toEqual(candidate);
  expect(await vault.status()).toBe("ready");
  expect(await vault.read()).toEqual(candidate);
  expect(disk.store).toEqual({ protectedCredentials: protectedData, theme: "dark" });

  failWrite = false;
  expect((await vault.validate({ ...candidate, token: "new-token" }, async () => validated)).success).toBe(true);
  expect((await vault.read())?.token).toBe("new-token");
});

it.each([
  [{ apiToken: "legacy-token" }, "incomplete"],
  [{ apiSecret: "legacy-secret" }, "incomplete"],
  [{}, "none"],
] as const)("classifies local credentials as %s", async (config, expected) => {
  const vault = createCredentialStore({ store: config }, protect);
  expect(await vault.status()).toBe(expected);
  expect(vault.has()).toBe(expected !== "none");
});

it.each([
  [{ apiToken: "", apiSecret: "" }, "none"],
  [{ apiToken: "  ", apiSecret: "\t" }, "none"],
  [{ apiToken: "token", apiSecret: " " }, "incomplete"],
  [{ apiToken: " ", apiSecret: "secret" }, "incomplete"],
] as const)("does not treat blank or partial plaintext credentials as ready: %s", async (config, expected) => {
  const vault = createCredentialStore({ store: config }, protect);
  expect(await vault.status()).toBe(expected);
  if (expected === "none") expect(await vault.read()).toBeUndefined();
  else await expect(vault.read()).rejects.toThrow("Invalid saved credentials");
});

it.each([
  "{invalid",
  JSON.stringify({ token: "token", secret: " " }),
  JSON.stringify({ token: "token" }),
])("classifies malformed protected credentials as incomplete: %s", async decryptedText => {
  const disk = { store: { protectedCredentials: Buffer.from("protected").toString("base64") } };
  const vault = createCredentialStore(disk, {
    ...protect,
    decrypt: async () => ({ result: decryptedText, shouldReEncrypt: false }),
  });
  expect(await vault.status()).toBe("incomplete");
  expect(vault.has()).toBe(true);
  await expect(vault.read()).rejects.toThrow();
});

it("retries a locked credential store without replacing the saved pair", async () => {
  const protectedCredentials = Buffer.from(JSON.stringify(candidate)).toString("base64");
  const disk = { store: { protectedCredentials } };
  const decrypt = jest.fn(protect.decrypt).mockRejectedValueOnce(new Error("locked"));
  const vault = createCredentialStore(disk, { ...protect, decrypt });
  expect(await vault.status()).toBe("unavailable");
  expect(vault.has()).toBe(true);
  expect(await vault.status()).toBe("ready");
  expect(await vault.read()).toEqual(candidate);
  expect(disk.store).toEqual({ protectedCredentials });
  expect(decrypt).toHaveBeenCalledTimes(2);
});

it("keeps a valid saved credential pair retryable after a cloud request fails", async () => {
  const disk = { store: { protectedCredentials: Buffer.from(JSON.stringify(candidate)).toString("base64") } };
  const vault = createCredentialStore(disk, protect);
  expect(await vault.status()).toBe("ready");
  const failed = await vault.validate(candidate, async () => ({ success: false, error: "offline" }));
  expect(failed.success).toBe(false);
  expect(await vault.status()).toBe("ready");
  expect(await vault.read()).toEqual(candidate);
});

it("attempts legacy cleanup even after current credential cleanup succeeds, and reports partial failure", async () => {
  const disk = { store: { protectedCredentials: Buffer.from(JSON.stringify(candidate)).toString("base64"), theme: "dark" } };
  let legacyStillPresent = true;
  const legacy = {
    has: () => legacyStillPresent,
    clear: () => { throw new Error("legacy settings are read only"); },
  };
  const vault = createCredentialStore(disk, protect, legacy);
  await expect(vault.clear()).rejects.toThrow("Cannot clear all saved credentials");
  expect(disk.store).toEqual({ theme: "dark" });
  expect(await vault.status()).toBe("incomplete");
  expect(vault.has()).toBe(true);
});

it("attempts legacy cleanup even when current credential cleanup fails", async () => {
  let readOnly = true;
  let current: { protectedCredentials?: string } = { protectedCredentials: Buffer.from(JSON.stringify(candidate)).toString("base64") };
  const disk = {
    get store() { return current; },
    set store(value) {
      if (readOnly) throw new Error("current settings are read only");
      current = value;
    },
  };
  const legacy = { has: () => false, clear: jest.fn() };
  const vault = createCredentialStore(disk, protect, legacy);
  expect(await vault.read()).toEqual(candidate);
  await expect(vault.clear()).rejects.toThrow("Cannot clear all saved credentials");
  expect(legacy.clear).toHaveBeenCalled();
  expect(vault.has()).toBe(true);
  expect(await vault.status()).toBe("incomplete");
  await expect(vault.read()).rejects.toThrow("Credential removal incomplete");
  readOnly = false;
  await vault.clear();
  expect(await vault.status()).toBe("none");
});

it("treats an unreadable legacy settings file as present so it can be replaced or cleared", async () => {
  const eacces = Object.assign(new Error("permission denied"), { code: "EACCES" });
  const legacy = { has: () => { throw eacces; }, clear: () => undefined };
  const vault = createCredentialStore({ store: {} }, protect, legacy);
  expect(await vault.status()).toBe("incomplete");
  expect(vault.has()).toBe(true);
});


it("does not restore credentials when re-encryption finishes after an explicit clear", async () => {
  const protectedData = Buffer.from(JSON.stringify(candidate)).toString("base64");
  let finishEncryption!: (value: Buffer) => void;
  let encryptStarted!: () => void;
  const encryptionStarted = new Promise<void>(resolve => { encryptStarted = resolve; });
  const disk = { store: { protectedCredentials: protectedData, theme: "dark" } };
  const vault = createCredentialStore(disk, {
    available: async () => true,
    encrypt: async value => {
      encryptStarted();
      return new Promise(resolve => { finishEncryption = resolve; });
    },
    decrypt: async () => ({ result: JSON.stringify(candidate), shouldReEncrypt: true }),
  });

  const read = vault.read();
  await encryptionStarted;
  await vault.clear();
  finishEncryption(Buffer.from("encrypted"));
  await expect(read).rejects.toThrow("Request superseded");
  expect(disk.store).toEqual({ theme: "dark" });
  expect(await vault.read()).toBeUndefined();
});

it.each([false, true])("does not restore a delayed read across account replacement (re-encryption %s)", async shouldReEncrypt => {
  let finish!: (value: { result: string; shouldReEncrypt: boolean }) => void;
  const disk = { store: { protectedCredentials: "old" } };
  const vault = createCredentialStore(disk, {
    ...protect, decrypt: () => new Promise(resolve => { finish = resolve; }),
  });
  const replacing = vault.validate(candidate, async () => validated);
  const stale = vault.read();
  expect((await replacing).success).toBe(true);
  finish({ result: JSON.stringify({ token: "old", secret: "previous" }), shouldReEncrypt });
  await expect(stale).rejects.toThrow("superseded");
  expect(await vault.read()).toEqual(candidate);
  expect(await createCredentialStore(disk, protect).read()).toEqual(candidate);
});

it("can cancel an unfinished import when the old file has disappeared", async () => {
  const disk = { store: { importLegacyCredentials: true } };
  const old = { has: () => false, read: jest.fn().mockReturnValueOnce(undefined).mockReturnValue(legacy), clear: jest.fn() };
  const vault = createCredentialStore(disk, protect, old);
  expect(await vault.status()).toBe("incomplete");
  expect(vault.has()).toBe(true);
  await vault.clear();
  expect(await createCredentialStore(disk, protect, old).read()).toBeUndefined();
  expect(old.read).toHaveBeenCalledTimes(1);
});

it.each([true, false])("restores the committed account after a reload during validation (success %s)", async success => {
  const disk = { store: { ...legacy } };
  const vault = createCredentialStore(disk, protect);
  const old = await vault.read();
  let finish!: (reply: typeof validated | { success: false; error: string }) => void;
  const saving = vault.validate(candidate, () => new Promise(resolve => { finish = resolve; }));
  const reloaded = vault.status().then(() => vault.read());
  await Promise.resolve();
  finish(success ? validated : { success: false, error: "offline" });
  await saving;
  expect(await reloaded).toEqual(success ? candidate : old);
});
