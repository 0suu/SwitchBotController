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
