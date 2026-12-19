// Builds the installer with WAVEWEB's own window.
//
//   node installer/custom/build.mjs
//
// It compiles the window (Setup.cs + Window.xaml) with the C# compiler that ships
// with Windows, then puts the regular installer made by electron-builder
// (dist/WAVEWEB-Setup-<version>.exe) behind it:
//
//   [window program][regular installer][notes][length of notes: 4 bytes]["WWSETUP1"]
//
// The regular installer stays the file automatic updates use; this one is for
// people who download the browser.
//
// Options (mostly for tests):
//   --payload <file>     the installer to carry (default: dist/<name>-Setup-<version>.exe)
//   --out <file>         where to write (default: dist/<name>-Installer-<version>.exe)
//   --installed <bytes>  size of the installed program (default: size of dist/win-unpacked)
//   --set key=value      overrides a note: version, guid, exe, folder, name
//   --window-only        compile the window and stop. That file is also the updater the browser
//                        ships with (resources/WAVEWEB-Update.exe): started with
//                        --update <installer> --version <v> --dir <folder> it puts in an update
//                        the browser has downloaded, with the same window.

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const require = createRequire(import.meta.url);
const pkg = require(path.join(root, 'package.json'));

const args = process.argv.slice(2);
const opt = name => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : undefined; };
const flag = name => args.includes('--' + name);
const sets = {};
args.forEach((a, i) => { if (a === '--set' && args[i + 1]) { const eq = args[i + 1].indexOf('='); if (eq > 0) sets[args[i + 1].slice(0, eq)] = args[i + 1].slice(eq + 1); } });

const product = (pkg.build && pkg.build.productName) || pkg.productName || pkg.name;
const version = sets.version || pkg.version;

// The same id electron-builder derives from appId; the regular installer keeps
// the install folder in the registry under it.
function installId() {
  const { UUID } = require('builder-util-runtime');
  return UUID.v5(pkg.build.appId, UUID.parse('50e065bc-3134-11e6-9bab-38c9862bdaf3'));
}

// Libraries for processors the build is not made for stay in dist/win-unpacked but the regular
// installer does not put them on disk (measured on a real installation of 2.3.1: 622 MB, not 808),
// so they are left out of the size the progress bar counts towards.
const builtFor = [].concat(...((pkg.build.win && pkg.build.win.target) || []).map(t => (t && t.arch) || []));
const skipFolders = builtFor.length && !builtFor.includes('arm64') ? new Set(['arm64']) : new Set();

function folderSize(dir) {
  let total = 0;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory() && skipFolders.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    total += entry.isDirectory() ? folderSize(full) : fs.statSync(full).size;
  }
  return total;
}

function compileWindow(out) {
  const framework = ['Framework64', 'Framework']
    .map(name => path.join(process.env.WINDIR || 'C:\\Windows', 'Microsoft.NET', name, 'v4.0.30319'))
    .find(dir => fs.existsSync(path.join(dir, 'csc.exe')));
  if (!framework) throw new Error('The C# compiler of .NET Framework 4 was not found in the Windows folder.');
  const numbers = (version.match(/\d+/g) || ['0']).slice(0, 3).map(Number);
  while (numbers.length < 4) numbers.push(0);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ww-setup-build-'));
  try {
    const info = path.join(tmp, 'AssemblyInfo.cs');
    fs.writeFileSync(info, [
      'using System.Reflection;',
      `[assembly: AssemblyTitle("${product} Setup")]`,
      `[assembly: AssemblyProduct("${product}")]`,
      `[assembly: AssemblyDescription("${product} Setup")]`,
      `[assembly: AssemblyCompany("${product}")]`,
      `[assembly: AssemblyCopyright("${product}")]`,
      `[assembly: AssemblyVersion("${numbers.join('.')}")]`,
      `[assembly: AssemblyFileVersion("${numbers.join('.')}")]`,
      `[assembly: AssemblyInformationalVersion("${version}")]`,
      '[assembly: System.Runtime.Versioning.TargetFramework(".NETFramework,Version=v4.6.2")]',
      '',
    ].join('\r\n'));
    // what this build installs; the updater mode has no notes at the end of the file to read it from
    const defaults = path.join(tmp, 'Defaults.txt');
    fs.writeFileSync(defaults, [
      `guid=${sets.guid || installId()}`,
      `exe=${sets.exe || product + '.exe'}`,
      `folder=${sets.folder || product}`,
      `name=${sets.name || product}`,
      '',
    ].join('\n'));
    const ref = name => '/r:' + path.join(framework, name);
    execFileSync(path.join(framework, 'csc.exe'), [
      '/nologo', '/target:winexe', '/optimize+', '/platform:anycpu', '/warnaserror-', '/utf8output',
      '/out:' + out,
      '/win32icon:' + path.join(here, 'setup.ico'),
      '/win32manifest:' + path.join(here, 'app.manifest'),
      '/resource:' + path.join(here, 'Window.xaml') + ',Window.xaml',
      '/resource:' + defaults + ',Defaults.txt',
      ref('System.dll'), ref('System.Core.dll'), ref('System.Xaml.dll'), ref('System.Windows.Forms.dll'),
      ref(path.join('WPF', 'WindowsBase.dll')), ref(path.join('WPF', 'PresentationCore.dll')), ref(path.join('WPF', 'PresentationFramework.dll')),
      path.join(here, 'Setup.cs'), info,
    ], { stdio: 'inherit' });
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

const dist = path.join(root, 'dist');
const out = path.resolve(opt('out') || path.join(dist, `${product}-Installer-${version}.exe`));
fs.mkdirSync(path.dirname(out), { recursive: true });

if (flag('window-only')) {
  compileWindow(out);
  console.log('window only:', out);
  process.exit(0);
}

const payload = path.resolve(opt('payload') || path.join(dist, `${product}-Setup-${version}.exe`));
if (!fs.existsSync(payload)) {
  console.error(`The regular installer is missing: ${payload}\nBuild it first (npm run build:win).`);
  process.exit(1);
}
let installed = Number(opt('installed'));
if (!Number.isFinite(installed)) {
  const unpacked = path.join(dist, 'win-unpacked');
  installed = fs.existsSync(unpacked) ? folderSize(unpacked) : 0;
}

const window = out + '.window.tmp';
compileWindow(window);

const size = fs.statSync(payload).size;
const hash = createHash('sha256');
const target = fs.openSync(out, 'w');
try {
  fs.writeSync(target, fs.readFileSync(window));
  const source = fs.openSync(payload, 'r');
  const buffer = Buffer.allocUnsafe(1 << 20);
  for (;;) {
    const n = fs.readSync(source, buffer, 0, buffer.length, null);
    if (n <= 0) break;
    hash.update(buffer.subarray(0, n));
    fs.writeSync(target, buffer, 0, n);
  }
  fs.closeSync(source);
  const notes = Buffer.from([
    `version=${version}`,
    `size=${size}`,
    `sha256=${hash.digest('hex')}`,
    `installed=${Math.round(installed)}`,
    `guid=${sets.guid || installId()}`,
    `exe=${sets.exe || product + '.exe'}`,
    `folder=${sets.folder || product}`,
    `name=${sets.name || product}`,
    '',
  ].join('\n'), 'utf8');
  const tail = Buffer.alloc(12);
  tail.writeInt32LE(notes.length, 0);
  tail.write('WWSETUP1', 4, 'ascii');
  fs.writeSync(target, notes);
  fs.writeSync(target, tail);
} finally {
  fs.closeSync(target);
  fs.rmSync(window, { force: true });
}
console.log(`${path.relative(root, out)}  ${(fs.statSync(out).size / 1048576).toFixed(1)} MB  (carries ${path.basename(payload)}, installed size ${(installed / 1048576).toFixed(0)} MB)`);
