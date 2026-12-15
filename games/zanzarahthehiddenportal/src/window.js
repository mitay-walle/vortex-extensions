'use strict';
const path = require('path');
const { spawn } = require('child_process');

function watchWindow(root, executable, warn, launch = spawn) {
  const system = path.join(root, 'System');
  if (!['zanzarah.exe', 'zanthp.exe'].some(name =>
    path.resolve(system, name).toLowerCase() === path.resolve(executable).toLowerCase())) return;
  const command = "$ErrorActionPreference='Stop'; Add-Type -Path $env:ZZ_WINDOW_SOURCE; [ZanWindow]::Run($env:ZZ_ENGINE,[long]$env:ZZ_SINCE)";
  const child = launch(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32/WindowsPowerShell/v1.0/powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-Command', command], {
      windowsHide: true, stdio: 'ignore',
      env: { ...process.env, ZZ_WINDOW_SOURCE: path.join(__dirname, 'ZanWindow.cs'),
        ZZ_ENGINE: path.join(system, 'zanthp.exe'), ZZ_SINCE: String(Date.now()) },
    });
  child.once('error', warn);
  child.once('exit', code => { if (code) warn(); });
  child.unref();
}
module.exports = { watchWindow };

