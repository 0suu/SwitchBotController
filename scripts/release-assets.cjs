const { createHash } = require('node:crypto');
const { readdir, readFile, stat } = require('node:fs/promises');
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

function expectedArtifactKind(name, version) {
  if (UPDATE_FILES.has(name)) return 'update';

  const prefix = `SwitchBot-Controller-${version}-`;
  if (!name.startsWith(prefix)) return null;

  const tail = name.slice(prefix.length);
  if (/^win-[A-Za-z0-9._-]+\.exe$/.test(tail)) return 'windows-installer';
  if (/^mac-[A-Za-z0-9._-]+\.(?:dmg|zip)$/.test(tail)) return 'mac-installer';
  if (/^win-[A-Za-z0-9._-]+\.exe\.blockmap$/.test(tail)) return 'blockmap';
  if (/^mac-[A-Za-z0-9._-]+\.(?:dmg|zip)\.blockmap$/.test(tail)) return 'blockmap';
  return null;
}

function isManagedReleaseAsset(name) {
  return /^SwitchBot-Controller-/i.test(name) || /^latest.*\.yml$/i.test(name);
}

async function verifyUpdateMetadata(assets, version) {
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
    if (!pathAsset) fail(`Update metadata references a missing installer: ${metadata.path}`);
    if (metadata.sha512 !== pathAsset.sha512) fail(`Update metadata SHA-512 does not match the installer: ${metadata.path}`);
    if (metadata.size !== undefined && metadata.size !== pathAsset.size) {
      fail(`Update metadata size does not match the installer: ${metadata.path}`);
    }
  }
}

async function inspectLocalAssets(directory, version) {
  assertFormalVersion(version);

  const entries = await readdir(directory, { withFileTypes: true });
  const assets = [];
  const names = new Set();
  for (const entry of entries) {
    const kind = expectedArtifactKind(entry.name, version);
    if (!kind) {
      if (entry.name.endsWith('.exe') || entry.name.endsWith('.dmg') || entry.name.endsWith('.zip') || entry.name.endsWith('.blockmap') || entry.name.endsWith('.yml')) {
        fail(`Unexpected release artifact name: ${entry.name}`);
      }
      continue;
    }
    if (!entry.isFile()) fail(`Release artifact is not a regular file: ${entry.name}`);

    const key = entry.name.toLowerCase();
    if (names.has(key)) fail(`Release artifact names collide without case sensitivity: ${entry.name}`);
    names.add(key);

    const filePath = path.join(directory, entry.name);
    const fileStat = await stat(filePath);
    if (fileStat.size <= 0) fail(`Release artifact is empty: ${entry.name}`);
    const contents = await readFile(filePath);
    assets.push({
      name: entry.name,
      path: filePath,
      size: fileStat.size,
      sha256: createHash('sha256').update(contents).digest('hex'),
      sha512: createHash('sha512').update(contents).digest('base64'),
      kind,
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

  const remoteByName = new Map();
  for (const asset of release.assets) {
    if (!asset || typeof asset.name !== 'string') fail('The release contains an asset without a name.');
    const key = asset.name.toLowerCase();
    if (remoteByName.has(key)) fail(`The release contains duplicate asset names: ${asset.name}`);
    if (asset.state !== 'uploaded') fail(`The existing release asset is not uploaded: ${asset.name}`);
    remoteByName.set(key, asset);
  }

  const localByName = new Map(localAssets.map((asset) => [asset.name.toLowerCase(), asset]));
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
    if (remote.name !== local.name) fail(`The existing release asset name does not match this build: ${remote.name}`);
    const remoteHash = typeof remote.digest === 'string' && remote.digest.startsWith('sha256:')
      ? remote.digest.slice('sha256:'.length).toLowerCase()
      : null;
    if (!remoteHash) fail(`The existing release asset has no SHA-256 digest: ${remote.name}`);
    if (remote.size !== local.size || remoteHash !== local.sha256) {
      fail(`The existing release asset does not match this build: ${remote.name}`);
    }
  }
  return missing;
}

async function syncRelease({ version, directory, repository, runGh }) {
  assertFormalVersion(version);
  if (!repository) fail('GITHUB_REPOSITORY is required.');
  if (typeof runGh !== 'function') fail('A gh command runner is required.');
  const localAssets = await inspectLocalAssets(directory, version);
  const assetPaths = localAssets.map((asset) => asset.path);

  const findRelease = async () => {
    const filter = `{count: length, matches: [.[] | select(.tag_name == "${version}") | {id,tag_name,draft,prerelease}]}`;
    for (let page = 1; ; page += 1) {
      const endpoint = `repos/${repository}/releases?per_page=100&page=${page}`;
      const result = await runGh(['api', '--jq', filter, endpoint]);
      checkedGhResult(result, 'gh api release list');
      const data = parseJson(result, 'gh api release list');
      if (!data || !Number.isSafeInteger(data.count) || data.count < 0 || data.count > 100 || !Array.isArray(data.matches)) {
        fail('gh api release list returned an invalid page.');
      }
      if (data.matches.length > 1) fail('The release list contains duplicate entries for this tag.');
      if (data.matches.length === 1) {
        const release = data.matches[0];
        if (release.draft !== true) fail('The existing release is published; refusing to modify it.');
        if (release.prerelease !== false) fail('The existing release is a prerelease or has an unknown prerelease status; refusing to mix it with a stable version.');
        if (!Number.isSafeInteger(release.id) || release.id <= 0) fail('The existing release has no valid database id.');
        return release;
      }
      if (data.count < 100) return null;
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
  if (!releaseRef) {
    const create = await runGh([
      'release', 'create', version,
      ...assetPaths,
      '--verify-tag', '--draft', '--generate-notes',
    ]);
    checkedGhResult(create, 'gh release create');
    releaseRef = await findRelease();
    if (!releaseRef) fail('The draft release was not visible after creation.');
  }

  let release = await fetchRelease(releaseRef.id);
  const missing = compareAssets(localAssets, release);
  if (missing.length > 0) {
    const upload = await runGh(['release', 'upload', version, ...missing.map((asset) => asset.path)]);
    checkedGhResult(upload, 'gh release upload');
  }

  release = await fetchRelease(releaseRef.id);
  const remaining = compareAssets(localAssets, release);
  if (remaining.length > 0) fail(`Release is still missing assets: ${remaining.map((asset) => asset.name).join(', ')}`);
}

function runGh(args) {
  const result = spawnSync('gh', args, { encoding: 'utf8' });
  if (result.error) return { status: 1, stdout: '', stderr: result.error.message };
  return { status: result.status, stdout: result.stdout || '', stderr: result.stderr || '' };
}

async function main(argv) {
  if (argv.length !== 4 || argv[0] !== 'sync') {
    fail('Usage: node scripts/release-assets.cjs sync <version> <release-directory> <owner/repository>');
  }
  await syncRelease({
    version: argv[1],
    directory: argv[2],
    repository: argv[3],
    runGh,
  });
  console.log('Release draft assets verified.');
}

if (require.main === module) {
  main(process.argv.slice(2)).catch((error) => {
    console.error(error.message);
    process.exitCode = 1;
  });
}

module.exports = { compareAssets, inspectLocalAssets, syncRelease };
