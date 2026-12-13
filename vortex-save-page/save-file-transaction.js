'use strict';

const fs = require('node:fs/promises');
const { constants, createReadStream } = require('node:fs');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');

async function publishSaveFile(source, target) {
  try {
    await fs.link(source, target);
  } catch (error) {
    if (!['EPERM', 'ENOSYS', 'ENOTSUP', 'EOPNOTSUPP', 'EXDEV'].includes(error.code)) throw error;
    await fs.copyFile(source, target, constants.COPYFILE_EXCL);
  }
}

async function cleanSaveStaging(folders) {
  const results = await Promise.allSettled(folders.map(async folder => fs.rm(folder, { recursive: true, force: true })));
  return results.flatMap((result, index) => result.status === 'rejected'
    ? [`${folders[index]}: ${result.reason?.message ?? result.reason}`]
    : []);
}

function resolveMember(root, relative) {
  const parts = relative.split(/[\\/]/);
  if (parts.some(part => !part || part === '.' || part === '..' || part.includes(':'))) {
    throw new Error(`Invalid save member path: ${relative}`);
  }
  return path.join(root, ...parts);
}

function saveMembers(save) {
  return save.members?.length
    ? save.members.map(member => ({ member, file: resolveMember(save.root, member) }))
    : [{ member: save.name, file: save.path }];
}

async function saveSize(save) {
  let size = 0;
  for (const { file } of saveMembers(save)) size += (await fs.stat(file)).size;
  return size;
}

async function fingerprint(file) {
  const stat = await fs.lstat(file);
  if (!stat.isFile()) throw new Error(`The save member is not a regular file: ${file}`);
  const hash = crypto.createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  const digest = hash.digest('hex');
  return { digest, identity: JSON.stringify([stat.dev, stat.ino, stat.size, stat.mtimeMs, digest]) };
}

async function matchesFingerprint(file, expected) {
  try {
    return (await fingerprint(file)).identity === expected.identity;
  } catch (error) {
    if (error.code === 'ENOENT') return false;
    throw error;
  }
}

async function removeVerifiedSource(save, members, cleanupWarnings) {
  for (const { file, expected } of members) {
    if (!await matchesFingerprint(file, expected)) return false;
  }
  const holding = await fs.mkdtemp(path.join(path.dirname(save.path), '.vortex-save-move-'));
  const displaced = [];
  let keepHolding = false;
  let changed = false;
  try {
    for (const [index, { file, expected }] of members.entries()) {
      const held = path.join(holding, String(index));
      try {
        await fs.rename(file, held);
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
        changed = true;
        break;
      }
      displaced.push({ file, held });
      if (!await matchesFingerprint(held, expected)) {
        changed = true;
        break;
      }
    }
    return !changed;
  } catch (error) {
    changed = true;
    throw error;
  } finally {
    if (changed) {
      const returned = await Promise.allSettled(displaced.map(({ file, held }) => publishSaveFile(held, file)));
      keepHolding = returned.some(result => result.status === 'rejected');
    }
    if (keepHolding) {
      throw new Error(`A save changed while it was being moved. Recovered files are at ${holding}.`);
    }
    cleanupWarnings.push(...await cleanSaveStaging([holding]));
  }
}

async function moveVerifiedSaveUnits(saves, copy) {
  const staging = await fs.mkdtemp(path.join(os.tmpdir(), 'vortex-save-move-'));
  const cleanupWarnings = [];
  try {
    const staged = [];
    for (const [index, save] of saves.entries()) {
      const root = path.join(staging, String(index));
      const members = [];
      for (const { member, file } of saveMembers(save)) {
        const expected = await fingerprint(file);
        const replica = resolveMember(root, member);
        await fs.mkdir(path.dirname(replica), { recursive: true });
        await fs.copyFile(file, replica, constants.COPYFILE_EXCL);
        if ((await fingerprint(replica)).digest !== expected.digest) {
          throw new Error(`The save changed during the copy: ${file}`);
        }
        members.push({ member, file, expected });
      }
      staged.push({
        save,
        members,
        replica: {
          ...save,
          accountPath: save.accountPath ?? save.root ?? path.dirname(save.path),
          path: resolveMember(root, save.name),
          root,
          members: members.map(({ member }) => member),
          size: undefined,
        },
      });
    }
    const result = await copy(staged.map(({ replica }) => replica));
    const kept = [];
    for (const { save, members } of staged) {
      if (!await removeVerifiedSource(save, members, cleanupWarnings)) kept.push(save.name);
    }
    return { ...result, kept, cleanupWarnings };
  } finally {
    cleanupWarnings.push(...await cleanSaveStaging([staging]));
  }
}

const recycleOnWindows = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
[Console]::InputEncoding = [Text.UTF8Encoding]::new($false)
[Console]::OutputEncoding = [Text.UTF8Encoding]::new($false)
$moved = 0
try {
  [string[]]$files = ConvertFrom-Json -InputObject ([Console]::In.ReadToEnd())
  $recycleBin = (New-Object -ComObject Shell.Application).NameSpace(10)
  if ($null -eq $recycleBin) { throw 'The Recycle Bin is unavailable.' }

  foreach ($file in $files) {
    $recycleBin.MoveHere($file, (4 -bor 1024 -bor 8192))
    $deadline = [DateTime]::UtcNow.AddSeconds(5)
    while (Test-Path -LiteralPath $file) {
      if ([DateTime]::UtcNow -ge $deadline) { throw "Windows could not move: $file" }
      Start-Sleep -Milliseconds 50
    }
    $moved++
  }
} catch {
  [Console]::Error.WriteLine("Moved $moved of $($files.Count) files to the Recycle Bin. $($_.Exception.Message)")
  exit 1
}
`;

function moveFilesToRecycleBin(files) {
  const executable = path.join(process.env.SystemRoot || 'C:\\Windows',
    'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const command = Buffer.from(recycleOnWindows, 'utf16le').toString('base64');
  return new Promise((resolve, reject) => {
    const child = execFile(executable, ['-NoProfile', '-NonInteractive', '-STA', '-EncodedCommand', command],
      { windowsHide: true }, (error, _stdout, stderr) => {
        if (error === null) resolve();
        else reject(new Error(stderr.trim() || 'Windows could not move the selected files to the Recycle Bin.',
          { cause: error }));
      });
    child.stdin.on('error', () => undefined);
    child.stdin.end(JSON.stringify(files));
  });
}

async function trashSaveUnits(saves) {
  const files = [...new Set(saves.flatMap(saveMembers).map(({ file }) => path.resolve(file)))];
  for (const file of files) {
    if (!(await fs.lstat(file)).isFile()) throw new Error(`The save is not a regular file: ${file}`);
  }
  if (files.length === 0) return;
  if (process.platform === 'win32') {
    await moveFilesToRecycleBin(files);
    return;
  }
  const { shell } = require('electron');
  if (typeof shell?.trashItem !== 'function') throw new Error('The operating system Trash is unavailable.');
  let moved = 0;
  try {
    for (const file of files) {
      await shell.trashItem(file);
      moved += 1;
    }
  } catch (error) {
    if (moved === 0) throw error;
    throw new Error(`Moved ${moved} of ${files.length} files to Trash. ${error.message}`, { cause: error });
  }
}

module.exports = { trashSaveUnits, resolveMember, publishSaveFile, cleanSaveStaging, saveSize, moveVerifiedSaveUnits };
