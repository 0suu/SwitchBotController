const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { mkdtemp, mkdir, readFile, rename, rm, writeFile } = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const yaml = require('js-yaml');
const { inspectLocalAssets, syncRelease } = require('./release-assets.cjs');

const VERSION = '1.2.3';
const REPOSITORY = 'owner/repository';

async function makeFixture(t, overrides = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'switchbot-release-test-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const directory = path.join(root, 'release');
  await mkdir(directory);

  const contents = {
    [`SwitchBot-Controller-${VERSION}-win-x64.exe`]: 'windows installer',
    [`SwitchBot-Controller-${VERSION}-win-x64.exe.blockmap`]: 'windows blockmap',
    [`SwitchBot-Controller-${VERSION}-mac-arm64.dmg`]: 'mac disk image',
    [`SwitchBot-Controller-${VERSION}-mac-arm64.zip`]: 'mac updater archive',
    [`SwitchBot-Controller-${VERSION}-mac-arm64.zip.blockmap`]: 'mac blockmap',
  };
  const updateMetadata = (names, pathName = names[0]) => {
    const files = names.map((name) => {
      const bytes = Buffer.from(contents[name]);
      return { name, size: bytes.length, sha512: createHash('sha512').update(bytes).digest('base64') };
    });
    const pathFile = files.find((file) => file.name === pathName);
    return `version: ${VERSION}\nfiles:\n${files.map((file) => `  - url: ${file.name}\n    sha512: ${file.sha512}\n    size: ${file.size}\n`).join('')}path: ${pathFile.name}\nsha512: ${pathFile.sha512}\n`;
  };
  Object.assign(contents, {
    'latest.yml': updateMetadata([`SwitchBot-Controller-${VERSION}-win-x64.exe`]),
    'latest-mac.yml': updateMetadata([
      `SwitchBot-Controller-${VERSION}-mac-arm64.zip`,
      `SwitchBot-Controller-${VERSION}-mac-arm64.dmg`,
    ]),
    ...overrides,
  });
  for (const [name, value] of Object.entries(contents)) {
    if (value === null) continue;
    await writeFile(path.join(directory, name), value);
  }
  return directory;
}

async function assetFromPath(filePath, { digest = true, size } = {}) {
  const contents = await readFile(filePath);
  return {
    name: path.basename(filePath),
    size: size ?? contents.length,
    state: 'uploaded',
    ...(digest ? { digest: `sha256:${createHash('sha256').update(contents).digest('hex')}` } : {}),
  };
}

const isUpload = args => args[0] === 'api' && args[1].startsWith('https://uploads.github.com/');

function makeFakeGh({ release = null, apiTag = null, listError = false, releasePage = 1, interruptUpload = false } = {}) {
  const calls = [];
  let currentRelease = release;
  const runGh = async (args) => {
    calls.push([...args]);
    if (args[0] === 'api' && args[1] === '--jq') {
      if (listError) return { status: 1, stdout: '', stderr: 'temporary API failure' };
      const page = Number(args[3].match(/[?&]page=(\d+)/)?.[1]);
      if (!currentRelease) return { status: 0, stdout: JSON.stringify({ count: 0, matches: [] }), stderr: '' };
      if (page < releasePage) return { status: 0, stdout: JSON.stringify({ count: 100, matches: [] }), stderr: '' };
      if (page === releasePage) {
        return { status: 0, stdout: JSON.stringify({ count: 1, matches: [{
          id: currentRelease.id ?? 42,
          tag_name: currentRelease.tag_name ?? VERSION,
          draft: currentRelease.draft,
          prerelease: currentRelease.prerelease,
        }] }), stderr: '' };
      }
      return { status: 0, stdout: JSON.stringify({ count: 0, matches: [] }), stderr: '' };
    }
    if (args[2] === '--method' && args[3] === 'DELETE') {
      assert.equal(currentRelease.draft, true);
      const index = currentRelease.assets.findIndex(asset => args[1] === `repos/${REPOSITORY}/releases/assets/${asset.id}`);
      assert.notEqual(index, -1);
      assert.equal(currentRelease.assets[index].state, 'starter');
      currentRelease.assets.splice(index, 1);
      return { status: 0 };
    }
    if (isUpload(args)) {
      assert.deepEqual(args.slice(2, 7), ['--method', 'POST', '-H', 'Content-Type: application/octet-stream', '--input']);
      assert.equal(currentRelease.draft, true);
      const asset = await assetFromPath(args[args.indexOf('--input') + 1]);
      assert.equal(args[1], `https://uploads.github.com/repos/${REPOSITORY}/releases/42/assets?name=${asset.name}`);
      assert.ok(!currentRelease.assets.some(existing => existing.name === asset.name));
      if (interruptUpload && currentRelease.assets.length === 2) {
        interruptUpload = false;
        return { status: 1, stderr: 'simulated interruption' };
      }
      currentRelease.assets.push(asset);
      return { status: 0 };
    }
    if (args[0] === 'api') {
      assert.deepEqual(args, ['api', `repos/${REPOSITORY}/releases/${currentRelease?.id ?? 42}`]);
      if (!currentRelease) return { status: 1, stdout: '', stderr: 'release not found' };
      return { status: 0, stdout: JSON.stringify({
        ...currentRelease,
        id: currentRelease.id ?? 42,
        tag_name: apiTag ?? currentRelease.tag_name ?? VERSION,
      }), stderr: '' };
    }
    if (args[0] === 'release' && args[1] === 'create') {
      assert.ok(args.includes('--verify-tag'));
      assert.ok(args.includes('--draft'));
      assert.ok(!args.includes('--clobber'));
      assert.equal(args[args.indexOf('--repo') + 1], REPOSITORY);
      currentRelease = { id: 42, tag_name: args[2], draft: true, prerelease: false, assets: [] };
      releasePage = 1;
      return { status: 0 };
    }
    assert.fail(`Unexpected fake gh invocation: ${args.join(' ')}`);
  };
  return { calls, runGh, getRelease: () => currentRelease };
}

test('local inventory checks required update metadata, installers, and updater blockmaps', async (t) => {
  const directory = await makeFixture(t);
  const assets = await inspectLocalAssets(directory, VERSION);
  assert.equal(assets.length, 7);
  assert.ok(assets.every((asset) => /^[a-f0-9]{64}$/.test(asset.sha256)));
  assert.ok(assets.every((asset) => asset.size > 0));

  const macMetadata = yaml.load(await readFile(path.join(directory, 'latest-mac.yml'), 'utf8'));
  assert.ok(macMetadata.files.some((file) => file.url.endsWith('.zip')));
  assert.ok(macMetadata.files.some((file) => file.url.endsWith('.dmg')));
  assert.ok(macMetadata.files.some((file) => file.url === macMetadata.path));
  assert.ok(macMetadata.path.endsWith('.zip'));
});

test('local inventory fails before contacting gh when a required updater file is missing', async (t) => {
  const directory = await makeFixture(t, { 'latest-mac.yml': null });
  const fake = makeFakeGh();
  await assert.rejects(
    syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh }),
    /Required update metadata is missing: latest-mac\.yml/,
  );
  assert.equal(fake.calls.length, 0);
});

test('only stable major.minor.patch versions are accepted', async (t) => {
  const directory = await makeFixture(t);
  const fake = makeFakeGh();
  for (const version of [`${VERSION}-rc.1`, `${VERSION}+build`, '01.2.3', 'v1.2.3', '1.2']) {
    await assert.rejects(
      syncRelease({ version, directory, repository: REPOSITORY, runGh: fake.runGh }),
      /stable numeric version/,
    );
  }
  assert.equal(fake.calls.length, 0);
});

test('a new draft is created once with all verified local assets', async (t) => {
  const directory = await makeFixture(t);
  const fake = makeFakeGh();
  await syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh });

  assert.equal(fake.getRelease().assets.length, 7);
  assert.equal(fake.calls.filter((args) => args[0] === 'release' && args[1] === 'create').length, 1);
  assert.equal(fake.calls.filter(isUpload).length, 7);
});

test('a retry keeps assets from an interrupted draft creation and fills only gaps', async (t) => {
  const directory = await makeFixture(t);
  const local = await inspectLocalAssets(directory, VERSION);
  const fake = makeFakeGh({ interruptUpload: true });

  await assert.rejects(
    syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh }),
    /simulated interruption/,
  );
  const retainedNames = fake.getRelease().assets.map((asset) => asset.name);
  assert.equal(retainedNames.length, 2);
  fake.calls.length = 0;

  await syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh });
  const uploadedNames = fake.calls.filter(isUpload).map(args => path.basename(args.at(-1)));
  assert.equal(fake.getRelease().assets.length, local.length);
  assert.ok(retainedNames.every((name) => !uploadedNames.includes(name)));
});

test('a retry replaces only the empty starter left by a failed upload, never during verification', async t => {
  const directory = await makeFixture(t);
  const fake = makeFakeGh({ interruptUpload: true });
  const options = { version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh };
  await assert.rejects(syncRelease(options), /simulated interruption/);
  const name = path.basename(fake.calls.filter(isUpload).at(-1).at(-1));
  const draft = fake.getRelease();
  const retained = draft.assets.slice();
  draft.assets.push({ name, id: 91, state: 'starter', size: 0 });
  fake.calls.length = 0;
  const expectedDraft = await syncRelease({ ...options, verifyOnly: true });
  assert.equal(expectedDraft, '42');
  assert.ok(fake.calls.every(args => !args.includes('--method')));
  await syncRelease({ ...options, expectedDraft });
  assert.deepEqual(fake.calls.filter(args => args.includes('DELETE')), [
    ['api', `repos/${REPOSITORY}/releases/assets/91`, '--method', 'DELETE'],
  ]);
  assert.deepEqual(draft.assets.slice(0, 2), retained);
  assert.equal(draft.assets.length, 7);
  assert.equal(draft.assets.find(asset => asset.name === name).state, 'uploaded');
  assert.equal(fake.calls.filter(isUpload).length, 5);
});

test('an unsafe starter or a conflicting completed file stops recovery before any write', async t => {
  const directory = await makeFixture(t);
  const [first, second] = await inspectLocalAssets(directory, VERSION);
  const starter = { name: first.name, id: 91, state: 'starter', size: 0 };
  for (const assets of [
    [{ ...starter, size: 1 }], [{ ...starter, id: 0 }], [{ ...starter, name: 'notes.txt' }],
    [{ ...starter, digest: 'sha256:abc' }], [starter, { ...starter, id: 92 }],
    [{ ...starter, name: first.name.toUpperCase() }], [{ ...starter, state: 'uploading' }],
    [starter, { ...await assetFromPath(second.path), size: 0 }],
  ]) {
    const fake = makeFakeGh({ release: { draft: true, prerelease: false, assets } });
    await assert.rejects(syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh }), /not uploaded|does not match|duplicate/);
    assert.ok(fake.calls.every(args => !args.includes('--method')));
  }
});

test('a failed removal, stale response or publication during recovery stops further writes', async t => {
  const directory = await makeFixture(t);
  const [first] = await inspectLocalAssets(directory, VERSION);
  for (const outcome of ['failure', 'stale', 'published']) {
    const starter = { name: first.name, state: 'starter', size: 0, id: 91 };
    const release = { draft: true, prerelease: false, assets: [starter] };
    const fake = makeFakeGh({ release });
    let deletes = 0;
    const runGh = async args => {
      if (!args.includes('DELETE')) return fake.runGh(args);
      assert.equal(++deletes, 1);
      if (outcome === 'failure') return { status: 1, stderr: 'access denied' };
      if (outcome === 'published') release.draft = false;
      return { status: 0 };
    };
    await assert.rejects(syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh }),
      /access denied|Unfinished upload during sync|published/);
    assert.equal(deletes, 1);
    assert.ok(!fake.calls.some(isUpload));
  }
});

test('release list API errors stop before draft creation', async (t) => {
  const directory = await makeFixture(t);
  const fake = makeFakeGh({ listError: true });
  await assert.rejects(
    syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh }),
    /gh api release list failed/,
  );
  assert.equal(fake.calls.some((args) => args[0] === 'release' && args[1] === 'create'), false);
});

test('release lookup filters each page and stops at the matching draft', async (t) => {
  const directory = await makeFixture(t);
  const local = await inspectLocalAssets(directory, VERSION);
  const fake = makeFakeGh({
    release: { draft: true, prerelease: false, assets: await Promise.all(local.map((asset) => assetFromPath(asset.path))) },
    releasePage: 2,
  });
  await syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh });

  const listCalls = fake.calls.filter((args) => args[0] === 'api' && args[1] === '--jq');
  assert.equal(listCalls.length, 2);
  assert.ok(listCalls[0][3].endsWith('page=1'));
  assert.ok(listCalls[1][3].endsWith('page=2'));
});

test('update metadata must reference existing installers with matching SHA-512 and size', async (t) => {
  const directory = await makeFixture(t);
  const metadataPath = path.join(directory, 'latest.yml');
  const valid = await readFile(metadataPath, 'utf8');
  const originalHash = valid.match(/^    sha512: (.+)$/m)[1];
  const originalSize = Number(valid.match(/^    size: (\d+)$/m)[1]);
  const fake = makeFakeGh();

  await writeFile(metadataPath, valid.replaceAll(originalHash, 'A'.repeat(originalHash.length)));
  await assert.rejects(
    syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh }),
    /SHA-512 does not match/,
  );
  await writeFile(metadataPath, valid.replace(`size: ${originalSize}`, `size: ${originalSize + 1}`));
  await assert.rejects(
    syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh }),
    /size does not match/,
  );
  assert.equal(fake.calls.length, 0);
});

test('mac update metadata requires both archives and consistent hashes', async (t) => {
  const directory = await makeFixture(t);
  const metadataPath = path.join(directory, 'latest-mac.yml');
  const valid = yaml.load(await readFile(metadataPath, 'utf8'));
  const fake = makeFakeGh();

  const withoutDmg = { ...valid, files: valid.files.filter((file) => !file.url.endsWith('.dmg')) };
  await writeFile(metadataPath, yaml.dump(withoutDmg));
  await assert.rejects(
    syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh }),
    /missing a required installer: latest-mac\.yml \(\.dmg\)/,
  );

  const badDmgHash = yaml.load(await readFile(path.join(directory, 'latest-mac.yml'), 'utf8'));
  badDmgHash.files.push(valid.files.find((file) => file.url.endsWith('.dmg')));
  badDmgHash.files.find((file) => file.url.endsWith('.dmg')).sha512 = 'invalid-hash';
  await writeFile(metadataPath, yaml.dump(badDmgHash));
  await assert.rejects(
    syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh }),
    /SHA-512 does not match the installer/,
  );
  assert.equal(fake.calls.length, 0);
});

test('update metadata path must also appear in files', async (t) => {
  const directory = await makeFixture(t);
  const extraZip = `SwitchBot-Controller-${VERSION}-mac-x64.zip`;
  const extraZipContents = Buffer.from('second mac updater archive');
  const extraSha512 = createHash('sha512').update(extraZipContents).digest('base64');
  await writeFile(path.join(directory, extraZip), extraZipContents);
  await writeFile(path.join(directory, `${extraZip}.blockmap`), 'second mac blockmap');

  const metadataPath = path.join(directory, 'latest-mac.yml');
  const metadata = yaml.load(await readFile(metadataPath, 'utf8'));
  metadata.path = extraZip;
  metadata.sha512 = extraSha512;
  await writeFile(metadataPath, yaml.dump(metadata));

  await assert.rejects(inspectLocalAssets(directory, VERSION), /path is missing from files/);
});

test('matching draft assets are left untouched', async (t) => {
  const directory = await makeFixture(t);
  const local = await inspectLocalAssets(directory, VERSION);
  const fake = makeFakeGh({ release: { draft: true, prerelease: false, assets: await Promise.all(local.map((asset) => assetFromPath(asset.path))) } });
  await syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh });

  assert.equal(fake.calls.filter(isUpload).length, 0);
  assert.equal(fake.calls.filter((args) => args[0] === 'release' && args[1] === 'create').length, 0);
});

test('a matching draft receives only missing assets without clobber', async (t) => {
  const directory = await makeFixture(t);
  const local = await inspectLocalAssets(directory, VERSION);
  const fake = makeFakeGh({ release: { draft: true, prerelease: false, assets: [await assetFromPath(local[0].path)] } });
  await syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh });

  assert.equal(fake.calls.filter(isUpload).length, local.length - 1);
  assert.equal(fake.getRelease().assets.length, local.length);
});

test('same-name assets with a different hash or size stop before upload', async (t) => {
  for (const suffix of ['.exe', '.dmg']) {
    for (const mismatch of ['hash', 'size']) {
      const directory = await makeFixture(t);
      const local = await inspectLocalAssets(directory, VERSION);
      const original = await assetFromPath(local.find((asset) => asset.name.endsWith(suffix)).path);
      const wrong = mismatch === 'hash'
        ? { ...original, digest: `sha256:${'0'.repeat(64)}` }
        : { ...original, size: original.size + 1 };
      const fake = makeFakeGh({ release: { draft: true, prerelease: false, assets: [wrong] } });

      await assert.rejects(
        syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh }),
        /does not match this build/,
      );
      assert.equal(fake.calls.some(isUpload), false);
      assert.equal(fake.calls.some((args) => args[0] === 'release' && args[1] === 'create'), false);
    }
  }
});

test('a case-only asset name collision is rejected rather than uploaded', async (t) => {
  const directory = await makeFixture(t);
  const local = await inspectLocalAssets(directory, VERSION);
  const productAsset = local.find((asset) => asset.name.startsWith('SwitchBot-Controller-'));
  const matching = await assetFromPath(productAsset.path);
  const fake = makeFakeGh({ release: {
    draft: true,
    prerelease: false,
    assets: [{ ...matching, name: matching.name.toLowerCase() }],
  } });
  await assert.rejects(
    syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh }),
    /name does not match this build/,
  );
  assert.equal(fake.calls.some(isUpload), false);
});

test('published releases and stale generated assets are rejected', async (t) => {
  const directory = await makeFixture(t);
  const local = await inspectLocalAssets(directory, VERSION);
  const published = makeFakeGh({ release: { draft: false, prerelease: false, assets: [] } });
  await assert.rejects(
    syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: published.runGh }),
    /published; refusing to modify it/,
  );
  assert.equal(published.calls.some(isUpload), false);

  const stale = makeFakeGh({ release: {
    draft: true,
    prerelease: false,
    assets: [{ name: 'SwitchBot-Controller-1.2.2-win-x64.exe', size: 1, digest: `sha256:${'0'.repeat(64)}`, state: 'uploaded' }],
  } });
  await assert.rejects(
    syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: stale.runGh }),
    /stale or unexpected generated asset/,
  );
  assert.equal(stale.calls.some(isUpload), false);
  assert.equal(local.length, 7);
});

test('a same-tag prerelease draft is rejected without uploading assets', async (t) => {
  const directory = await makeFixture(t);
  const fake = makeFakeGh({ release: { draft: true, prerelease: true, assets: [] } });
  await assert.rejects(
    syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh }),
    /prerelease.*refusing to mix/,
  );
  assert.equal(fake.calls.some((args) => args[0] === 'api' && args[1].endsWith('/releases/42')), false);
  assert.equal(fake.calls.some(isUpload), false);
});

test('the release API response must match the requested tag', async (t) => {
  const directory = await makeFixture(t);
  const fake = makeFakeGh({
    release: { draft: true, prerelease: false, assets: [] },
    apiTag: '1.2.2',
  });
  await assert.rejects(
    syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh }),
    /identity does not match/,
  );
  assert.equal(fake.calls.some(isUpload), false);
});

test('an existing draft asset without a digest is not assumed to match', async (t) => {
  const directory = await makeFixture(t);
  const local = await inspectLocalAssets(directory, VERSION);
  const fake = makeFakeGh({ release: { draft: true, prerelease: false, assets: [await assetFromPath(local[0].path, { digest: false })] } });

  await assert.rejects(
    syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh }),
    /no SHA-256 digest/,
  );
  assert.equal(fake.calls.some(isUpload), false);
});

test('an installer outside the update metadata is never uploaded', async (t) => {
  for (const suffix of ['win-arm64.exe', 'mac-x64.zip', 'mac-x64.dmg']) {
    const name = `SwitchBot-Controller-${VERSION}-${suffix}`;
    const directory = await makeFixture(t, { [name]: 'stale installer', [name + '.blockmap']: 'old blockmap' });
    await assert.rejects(inspectLocalAssets(directory, VERSION), /missing from update metadata/);
  }
});

test('publication between uploads stops the next write', async (t) => {
  const directory = await makeFixture(t);
  const fake = makeFakeGh();
  const runGh = async args => {
    const result = await fake.runGh(args);
    if (isUpload(args)) fake.getRelease().draft = false;
    return result;
  };
  await assert.rejects(syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh }), /published/);
  assert.equal(fake.calls.filter(isUpload).length, 1);
});

test('a second page containing the same tag blocks writes', async (t) => {
  const directory = await makeFixture(t);
  const fake = makeFakeGh({ release: { draft: true, prerelease: false, assets: [] } });
  const runGh = async args => {
    const result = await fake.runGh(args);
    if (args[1] === '--jq') {
      const data = JSON.parse(result.stdout);
      if (args[3].endsWith('page=1')) data.count = 100;
      else data.matches = [{ id: 43, draft: true, prerelease: false }];
      result.stdout = JSON.stringify(data);
    }
    return result;
  };
  await assert.rejects(syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh }), /duplicate/);
  assert.equal(fake.calls.filter(isUpload).length, 0);
});

test('an unexpected installer or unfinished upload stops subsequent writes', async (t) => {
  const directory = await makeFixture(t);
  for (const asset of [{ name: 'setup.exe', state: 'uploaded' }, { name: 'partial', state: 'starter' }]) {
    const fake = makeFakeGh();
    const runGh = async args => {
      const result = await fake.runGh(args);
      if (isUpload(args)) fake.getRelease().assets.push(asset);
      return result;
    };
    await assert.rejects(syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh }), /unexpected|not uploaded/);
    assert.equal(fake.calls.filter(isUpload).length, 1);
  }
});

test('preflight inspects the draft before tagging and never creates or uploads assets', async (t) => {
  const directory = await makeFixture(t);
  const options = { version: VERSION, directory, repository: REPOSITORY, verifyOnly: true };
  for (const release of [null, { draft: true, prerelease: false, assets: [] }]) {
    const fake = makeFakeGh({ release });
    assert.equal(await syncRelease({ ...options, runGh: fake.runGh }), release ? '42' : 'none');
    assert.ok(fake.calls.every(args => args[0] === 'api' && !isUpload(args)));
  }
  const conflict = await assetFromPath(path.join(directory, 'latest.yml'), { size: 10 });
  const fake = makeFakeGh({ release: { draft: true, prerelease: false, assets: [conflict] } });
  await assert.rejects(syncRelease({ ...options, runGh: fake.runGh }), /does not match this build/);
  assert.equal(fake.calls.some(isUpload), false);
});

test('macOS updater and disk image must target the same architecture', async (t) => {
  const directory = await makeFixture(t);
  const oldName = `SwitchBot-Controller-${VERSION}-mac-arm64.dmg`;
  const newName = oldName.replace('arm64', 'x64');
  await rename(path.join(directory, oldName), path.join(directory, newName));
  const file = path.join(directory, 'latest-mac.yml');
  await writeFile(file, (await readFile(file, 'utf8')).replace(oldName, newName));
  await assert.rejects(inspectLocalAssets(directory, VERSION), /architectures do not match/);
});

test('deleting, replacing, or adding a draft after preflight stops all writes', async (t) => {
  const directory = await makeFixture(t);
  const draft = { id: 42, draft: true, prerelease: false, assets: [] };
  for (const [expectedDraft, release] of [['42', null], ['42', { ...draft, id: 43 }], ['none', draft]]) {
    const fake = makeFakeGh({ release });
    await assert.rejects(syncRelease({
      version: VERSION, directory, repository: REPOSITORY, expectedDraft, runGh: fake.runGh,
    }), /changed after preflight/);
    assert.ok(fake.calls.every(args => args[0] === 'api' && !isUpload(args)));
  }
});
