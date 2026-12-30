/** @jest-environment node */
import { createCredentialStore } from "../credentials";

const protect = {
  available: async () => true,
  encrypt: async (value: string) => Buffer.from(value),
  decrypt: async (value: Buffer) => ({ result: value.toString(), shouldReEncrypt: false }),
};
const legacy = { apiToken: "old", apiSecret: "secret", theme: "light" };
const candidate = { token: "new", secret: "test" };
const validated = { success: true, data: { statusCode: 100, body: { deviceList: [] } } };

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
  expect(vault.status()).toBe("incomplete");
  expect(vault.has()).toBe(true);
  expect(await vault.read()).toBeUndefined();

  await vault.clear();
  expect(vault.status()).toBe("none");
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
  expect(vault.status()).toBe("ready");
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
  expect(vault.status()).toBe("ready");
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
] as const)("classifies local credentials as %s", (config, expected) => {
  const vault = createCredentialStore({ store: config }, protect);
  expect(vault.status()).toBe(expected);
  expect(vault.has()).toBe(expected !== "none");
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
