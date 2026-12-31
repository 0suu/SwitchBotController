const { createHash } = require('node:crypto');
const { createReadStream } = require('node:fs');
const { readdir, readFile } = require('node:fs/promises');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const yaml = require('js-yaml');

const UPDATE_FILES = new Set(['latest.yml', 'latest-mac.yml']);

function fail(message) {
  throw new Error(message);
}

function assertFormalVersion(version) {
  if (!/^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/.test(version)) {
    fail('Release version must be a stable numeric version in major.minor.patch form.');
  }
}

function isReleaseAsset(name, version) {
  const prefix = `SwitchBot-Controller-${version}-`;
  return UPDATE_FILES.has(name) || (name.startsWith(prefix) &&
    /^(?:win-[a-z0-9]+\.exe|mac-[a-z0-9]+\.(?:dmg|zip))(?:\.blockmap)?$/.test(name.slice(prefix.length)));
}

function isManagedReleaseAsset(name) {
  return /^SwitchBot-Controller-/i.test(name) || /^latest.*\.yml$/i.test(name) || /\.(exe|dmg|zip|blockmap)$/i.test(name);
}

async function verifyUpdateMetadata(assets, version) {
  const referenced = new Set();
  const byName = new Map(assets.map((asset) => [asset.name, asset]));
  for (const metadataName of UPDATE_FILES) {
    const metadataAsset = byName.get(metadataName);
    let metadata;
    try {
      metadata = yaml.load(await readFile(metadataAsset.path, 'utf8'));
    } catch (error) {
      fail(`Update metadata cannot be parsed (${metadataName}): ${error.message}`);
    }
    if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
      fail(`Update metadata is not a mapping: ${metadataName}`);
    }
    if (metadata.version !== version) fail(`Update metadata version does not match the release: ${metadataName}`);
    if (!Array.isArray(metadata.files) || metadata.files.length === 0) fail(`Update metadata has no files: ${metadataName}`);

    const allowedExtensions = metadataName === 'latest.yml' ? ['.exe'] : ['.zip', '.dmg'];
    for (const entry of metadata.files) {
      if (!entry || typeof entry.url !== 'string' || !allowedExtensions.some((extension) => entry.url.endsWith(extension))) {
        fail(`Update metadata references an unexpected installer: ${metadataName}`);
      }
      if (referenced.has(entry.url)) fail(`Duplicate installer in update metadata: ${entry.url}`);
      referenced.add(entry.url);
      const artifact = byName.get(entry.url);
      if (!artifact) fail(`Update metadata references a missing installer: ${entry.url}`);
      if (entry.sha512 !== artifact.sha512) fail(`Update metadata SHA-512 does not match the installer: ${entry.url}`);
      if (!Number.isSafeInteger(entry.size) || entry.size !== artifact.size) {
        fail(`Update metadata size does not match the installer: ${entry.url}`);
      }
    }

    for (const extension of allowedExtensions) {
      if (!metadata.files.some((entry) => entry.url.endsWith(extension))) {
        fail(`Update metadata is missing a required installer: ${metadataName} (${extension})`);
      }
    }
    const pathExtension = metadataName === 'latest.yml' ? '.exe' : '.zip';
    if (typeof metadata.path !== 'string' || !metadata.path.endsWith(pathExtension)) {
      fail(`Update metadata has an unexpected path: ${metadataName}`);
    }
    if (!metadata.files.some((entry) => entry.url === metadata.path)) {
      fail(`Update metadata path is missing from files: ${metadataName}`);
    }
    const pathAsset = byName.get(metadata.path);
    if (metadata.sha512 !== pathAsset.sha512) fail(`Update metadata SHA-512 does not match the installer: ${metadata.path}`);
    if (metadata.size !== undefined && metadata.size !== pathAsset.size) {
      fail(`Update metadata size does not match the installer: ${metadata.path}`);
    }
  }
  for (const { name } of assets) {
    if (!UPDATE_FILES.has(name) && !name.endsWith('.blockmap') && !referenced.has(name)) {
      fail(`Installer is missing from update metadata: ${name}`);
    }
  }
}

async function inspectLocalAssets(directory, version) {
  assertFormalVersion(version);

  const entries = await readdir(directory, { withFileTypes: true });
  const assets = [];
  const names = new Set();
  for (const entry of entries) {
    if (!isReleaseAsset(entry.name, version)) {
      if (/\.(exe|dmg|zip|blockmap|yml)$/i.test(entry.name)) {
        fail(`Unexpected release artifact name: ${entry.name}`);
      }
      continue;
    }
    if (!entry.isFile()) fail(`Release artifact is not a regular file: ${entry.name}`);

    const key = entry.name.toLowerCase();
    if (names.has(key)) fail(`Release artifact names collide without case sensitivity: ${entry.name}`);
    names.add(key);

    const filePath = path.join(directory, entry.name);
    let size = 0;
    const sha256 = createHash('sha256');
    const sha512 = createHash('sha512');
    for await (const chunk of createReadStream(filePath)) {
      size += chunk.length;
      sha256.update(chunk);
      sha512.update(chunk);
    }
    if (!size) fail(`Release artifact is empty: ${entry.name}`);
    assets.push({
      name: entry.name, path: filePath, size,
      sha256: sha256.digest('hex'), sha512: sha512.digest('base64'),
    });
  }

  const has = (predicate) => assets.some((asset) => predicate(asset.name));
  for (const required of UPDATE_FILES) {
    if (!has((name) => name === required)) fail(`Required update metadata is missing: ${required}`);
  }
  if (!has((name) => name.endsWith('.exe'))) fail('Windows installer (.exe) is missing.');
  if (!has((name) => name.endsWith('.dmg'))) fail('macOS disk image (.dmg) is missing.');
  if (!has((name) => name.endsWith('.zip'))) fail('macOS updater archive (.zip) is missing.');

  for (const asset of assets) {
    if (asset.name.endsWith('.exe') || asset.name.endsWith('.zip')) {
      if (!has((name) => name === `${asset.name}.blockmap`)) {
        fail(`Required updater blockmap is missing for ${asset.name}.`);
      }
    }
    if (asset.name.endsWith('.blockmap')) {
      const target = asset.name.slice(0, -'.blockmap'.length);
      if (!has((name) => name === target)) fail(`Blockmap has no matching package: ${asset.name}`);
    }
  }

  await verifyUpdateMetadata(assets, version);
  for (const name of names) {
    if (name.endsWith('.dmg') && !names.has(name.replace(/\.dmg$/, '.zip')) ||
        name.endsWith('.zip') && !names.has(name.replace(/\.zip$/, '.dmg'))) {
      fail(`macOS installer and updater architectures do not match: ${name}`);
    }
  }

  return assets.sort((left, right) => left.name.localeCompare(right.name));
}

function parseJson(result, description) {
  try {
    return JSON.parse(result.stdout);
  } catch {
    fail(`${description} did not return valid JSON.`);
  }
}

function checkedGhResult(result, description) {
  if (!result || result.status !== 0) {
    const detail = result && result.stderr ? `: ${result.stderr.trim()}` : '';
    fail(`${description} failed${detail}`);
  }
}

function compareAssets(localAssets, release) {
  if (!release || release.draft !== true) fail('The existing release is not a draft.');
  if (!Array.isArray(release.assets)) fail('The existing release has no valid asset list.');

  const localByName = new Map(localAssets.map((asset) => [asset.name.toLowerCase(), asset]));
  const remoteByName = new Map();
  let starter;
  for (const asset of release.assets) {
    if (!asset || typeof asset.name !== 'string') fail('The release contains an asset without a name.');
    const key = asset.name.toLowerCase();
    if (remoteByName.has(key)) fail(`The release contains duplicate asset names: ${asset.name}`);
    if (asset.state !== 'uploaded') {
      // A failed GitHub upload can reserve the name with an empty starter.
      if (asset.state !== 'starter' || asset.size !== 0 || asset.digest != null ||
          !Number.isSafeInteger(asset.id) || asset.id <= 0 || localByName.get(key)?.name !== asset.name) {
        fail(`The existing release asset is not uploaded: ${asset.name}`);
      }
      starter ??= asset;
    }
    remoteByName.set(key, asset);
  }

  for (const remote of release.assets) {
    if (isManagedReleaseAsset(remote.name) && !localByName.has(remote.name.toLowerCase())) {
      fail(`The release contains a stale or unexpected generated asset: ${remote.name}`);
    }
  }

  const missing = [];
  for (const local of localAssets) {
    const remote = remoteByName.get(local.name.toLowerCase());
    if (!remote) {
      missing.push(local);
      continue;
    }
    if (remote.state === 'starter') continue;
    if (remote.name !== local.name) fail(`The existing release asset name does not match this build: ${remote.name}`);
    const remoteHash = typeof remote.digest === 'string' && remote.digest.startsWith('sha256:')
      ? remote.digest.slice('sha256:'.length).toLowerCase()
      : null;
    if (!remoteHash) fail(`The existing release asset has no SHA-256 digest: ${remote.name}`);
    if (remote.size !== local.size || remoteHash !== local.sha256) {
      fail(`The existing release asset does not match this build: ${remote.name}`);
    }
  }
  return { missing, starter };
}

async function syncRelease({ version, directory, repository, runGh, verifyOnly = false, expectedDraft }) {
  if (!repository) fail('GITHUB_REPOSITORY is required.');
  const localAssets = await inspectLocalAssets(directory, version);

  const findRelease = async () => {
    let match = null;
    const filter = `{count: length, matches: [.[] | select(.tag_name == "${version}") | {id,tag_name,draft,prerelease}]}`;
    for (let page = 1; ; page += 1) {
      const endpoint = `repos/${repository}/releases?per_page=100&page=${page}`;
      const result = await runGh(['api', '--jq', filter, endpoint]);
      checkedGhResult(result, 'gh api release list');
      const data = parseJson(result, 'gh api release list');
      if (!data || !Number.isSafeInteger(data.count) || data.count < 0 || data.count > 100 || !Array.isArray(data.matches)) {
        fail('gh api release list returned an invalid page.');
      }
      if (data.matches.length > 1 || (match && data.matches.length)) fail('The release list contains duplicate entries for this tag.');
      if (data.matches.length === 1) {
        const release = data.matches[0];
        if (release.draft !== true) fail('The existing release is published; refusing to modify it.');
        if (release.prerelease !== false) fail('The existing release is a prerelease or has an unknown prerelease status; refusing to mix it with a stable version.');
        if (!Number.isSafeInteger(release.id) || release.id <= 0) fail('The existing release has no valid database id.');
        match = release;
      }
      if (data.count < 100) return match;
    }
  };
  const fetchRelease = async (releaseId) => {
    const result = await runGh(['api', `repos/${repository}/releases/${releaseId}`]);
    checkedGhResult(result, 'gh api release lookup');
    const release = parseJson(result, 'gh api release lookup');
    if (release.id !== releaseId || release.tag_name !== version) fail('The release identity does not match the requested stable version.');
    if (release.draft !== true) fail('The release is published; refusing to modify or accept it.');
    if (release.prerelease !== false) fail('The release is a prerelease or has an unknown prerelease status; refusing to mix it with a stable version.');
    return release;
  };

  let releaseRef = await findRelease();
  const draftId = releaseRef ? String(releaseRef.id) : 'none';
  if (verifyOnly) {
    if (releaseRef) compareAssets(localAssets, await fetchRelease(releaseRef.id));
    return draftId;
  }
  if (expectedDraft !== undefined && draftId !== expectedDraft) fail('The draft changed after preflight.');
  if (!releaseRef) {
    const create = await runGh([
      'release', 'create', version,
      '--repo', repository,
      '--verify-tag', '--draft', '--generate-notes',
    ]);
    checkedGhResult(create, 'gh release create');
    releaseRef = await findRelease();
    if (!releaseRef) fail('The draft release was not visible after creation.');
  }

  // Recheck between uploads and address the verified draft by ID, not by tag.
  const sent = new Set();
  const removed = new Set();
  for (;;) {
    const release = await fetchRelease(releaseRef.id);
    const { missing, starter } = compareAssets(localAssets, release);
    if (starter) {
      // Only recover a previous run. Recheck the draft and all hashes after each removal.
      if (draftId === 'none' || sent.size || removed.has(starter.name)) fail(`Unfinished upload during sync: ${starter.name}`);
      const result = await runGh(['api', `repos/${repository}/releases/assets/${starter.id}`, '--method', 'DELETE']);
      checkedGhResult(result, `Removal of empty starter ${starter.name} (ID ${starter.id})`);
      removed.add(starter.name);
      continue;
    }
    const [asset] = missing;
    if (!asset) return;
    if (sent.has(asset.name)) fail(`Upload could not be verified: ${asset.name}`);
    const url = `https://uploads.github.com/repos/${repository}/releases/${release.id}/assets?name=${encodeURIComponent(asset.name)}`;
    const result = await runGh(['api', url, '--method', 'POST', '-H', 'Content-Type: application/octet-stream', '--input', asset.path]);
    checkedGhResult(result, `Upload of ${asset.name}`);
    sent.add(asset.name);
    if ((await findRelease())?.id !== releaseRef.id) fail('The draft changed during upload.');
  }
}

function runGh(args) {
  const result = spawnSync('gh', args, { encoding: 'utf8' });
  if (result.error) return { status: 1, stdout: '', stderr: result.error.message };
  return { status: result.status, stdout: result.stdout || '', stderr: result.stderr || '' };
}

async function main(argv) {
  if (argv.length === 3 && argv[0] === 'verify') {
    await inspectLocalAssets(argv[2], argv[1]);
    return;
  }
  const verifyOnly = argv[0] === 'verify';
  if (!(verifyOnly && argv.length === 4) && !(argv[0] === 'sync' && argv.length === 5)) {
    fail('Usage: verify <version> <directory> [owner/repository] or sync <version> <directory> <owner/repository> <draft-id|none>');
  }
  const draftId = await syncRelease({
    version: argv[1],
    directory: argv[2],
    repository: argv[3],
    verifyOnly,
    expectedDraft: argv[4],
    runGh,
  });
  console.log(verifyOnly ? draftId : 'Release draft assets verified.');
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { inspectLocalAssets, syncRelease };
