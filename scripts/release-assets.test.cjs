const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const { mkdtemp, mkdir, readFile, rm, writeFile } = require('node:fs/promises');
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

function makeFakeGh({ release = null, apiTag = null, listError = false, releasePage = 1, interruptCreate = false } = {}) {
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
    if (args[0] === 'api') {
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
      const assetPaths = args.slice(3).filter((value) => !value.startsWith('--'));
      currentRelease = { id: 42, tag_name: args[2], draft: true, prerelease: false, assets: [] };
      releasePage = 1;
      const initialPaths = interruptCreate ? assetPaths.slice(0, 2) : assetPaths;
      for (const filePath of initialPaths) currentRelease.assets.push(await assetFromPath(filePath));
      if (interruptCreate) {
        interruptCreate = false;
        return { status: 1, stdout: '', stderr: 'simulated interruption after partial asset creation' };
      }
      return { status: 0, stdout: '', stderr: '' };
    }
    if (args[0] === 'release' && args[1] === 'upload') {
      assert.ok(!args.includes('--clobber'));
      const paths = args.slice(3);
      for (const filePath of paths) {
        const asset = await assetFromPath(filePath);
        assert.ok(!currentRelease.assets.some((existing) => existing.name === asset.name), 'existing assets are never replaced');
        currentRelease.assets.push(asset);
      }
      return { status: 0, stdout: '', stderr: '' };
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
  assert.equal(fake.calls.filter((args) => args[0] === 'release' && args[1] === 'upload').length, 0);
});

test('a retry keeps assets from an interrupted draft creation and fills only gaps', async (t) => {
  const directory = await makeFixture(t);
  const local = await inspectLocalAssets(directory, VERSION);
  const fake = makeFakeGh({ interruptCreate: true });

  await assert.rejects(
    syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh }),
    /gh release create failed/,
  );
  const retainedNames = fake.getRelease().assets.map((asset) => asset.name);
  assert.equal(retainedNames.length, 2);

  await syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh });
  const upload = fake.calls.find((args) => args[0] === 'release' && args[1] === 'upload');
  const uploadedNames = upload.slice(3).map((filePath) => path.basename(filePath));
  assert.equal(fake.getRelease().assets.length, local.length);
  assert.ok(retainedNames.every((name) => !uploadedNames.includes(name)));
  assert.ok(!upload.includes('--clobber'));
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

  assert.equal(fake.calls.filter((args) => args[0] === 'release' && args[1] === 'upload').length, 0);
  assert.equal(fake.calls.filter((args) => args[0] === 'release' && args[1] === 'create').length, 0);
});

test('a matching draft receives only missing assets without clobber', async (t) => {
  const directory = await makeFixture(t);
  const local = await inspectLocalAssets(directory, VERSION);
  const fake = makeFakeGh({ release: { draft: true, prerelease: false, assets: [await assetFromPath(local[0].path)] } });
  await syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh });

  const upload = fake.calls.find((args) => args[0] === 'release' && args[1] === 'upload');
  assert.ok(upload);
  assert.equal(upload.length - 3, local.length - 1);
  assert.ok(!upload.includes('--clobber'));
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
      assert.equal(fake.calls.some((args) => args[0] === 'release' && args[1] === 'upload'), false);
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
  assert.equal(fake.calls.some((args) => args[0] === 'release' && args[1] === 'upload'), false);
});

test('published releases and stale generated assets are rejected', async (t) => {
  const directory = await makeFixture(t);
  const local = await inspectLocalAssets(directory, VERSION);
  const published = makeFakeGh({ release: { draft: false, prerelease: false, assets: [] } });
  await assert.rejects(
    syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: published.runGh }),
    /published; refusing to modify it/,
  );
  assert.equal(published.calls.some((args) => args[0] === 'release' && args[1] === 'upload'), false);

  const stale = makeFakeGh({ release: {
    draft: true,
    prerelease: false,
    assets: [{ name: 'SwitchBot-Controller-1.2.2-win-x64.exe', size: 1, digest: `sha256:${'0'.repeat(64)}`, state: 'uploaded' }],
  } });
  await assert.rejects(
    syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: stale.runGh }),
    /stale or unexpected generated asset/,
  );
  assert.equal(stale.calls.some((args) => args[0] === 'release' && args[1] === 'upload'), false);
  assert.equal(local.length, 7);
});

test('a same-tag prerelease draft is rejected without uploading assets', async (t) => {
  const directory = await makeFixture(t);
  const fake = makeFakeGh({ release: { draft: true, prerelease: true, assets: [] } });
  await assert.rejects(
    syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh }),
    /prerelease.*refusing to mix/,
  );
  assert.equal(fake.calls.some((args) => args[0] === 'api' && args[3]?.endsWith('/releases/42')), false);
  assert.equal(fake.calls.some((args) => args[0] === 'release' && args[1] === 'upload'), false);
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
  assert.equal(fake.calls.some((args) => args[0] === 'release' && args[1] === 'upload'), false);
});

test('an existing draft asset without a digest is not assumed to match', async (t) => {
  const directory = await makeFixture(t);
  const local = await inspectLocalAssets(directory, VERSION);
  const fake = makeFakeGh({ release: { draft: true, prerelease: false, assets: [await assetFromPath(local[0].path, { digest: false })] } });

  await assert.rejects(
    syncRelease({ version: VERSION, directory, repository: REPOSITORY, runGh: fake.runGh }),
    /no SHA-256 digest/,
  );
  assert.equal(fake.calls.some((args) => args[0] === 'release' && args[1] === 'upload'), false);
});
