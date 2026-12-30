// Runs the tests in this folder, each in its own temporary copy of Obsidian with the test vault. Your own
// Obsidian and vaults are not touched. Usage: node test/app/run.mjs [name ...]
// OBSIDIAN is the path of the app, if it is not in the usual place on Windows. KEEP=1 keeps the screenshots.
// On Windows the tests run on a desktop you do not see. SHOW=1 shows them.
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const here = import.meta.dirname;
const root = path.resolve(here, '../..');
const app = process.env.OBSIDIAN ?? path.join(process.env.LOCALAPPDATA ?? '', 'Programs/Obsidian/Obsidian.exe');
const AT_ONCE = 3; // more makes the checks for hover and focus unreliable
const ALONE = new Set(['settings', 'focus-mode', 'private-snapshot']); // other windows taking the focus disturb these
const LEFTOVERS = { 'private-snapshot': 'QUOKKA' }; // text that must not be on disk after Obsidian has closed

if (!existsSync(app)) throw new Error('Obsidian was not found. Set OBSIDIAN to its path.');
if (!existsSync(path.join(root, 'main.js'))) throw new Error('Run "npm run build" first.');
const all = readdirSync(here).filter((name) => name.endsWith('.test.cjs')).map((name) => name.slice(0, -'.test.cjs'.length));
const names = process.argv.length > 2 ? process.argv.slice(2) : all;
const temp = mkdtempSync(path.join(tmpdir(), 'prose-test-'));

const filesWith = (folder, text) => readdirSync(folder, { recursive: true, withFileTypes: true })
  .filter((entry) => entry.isFile()).map((entry) => path.join(entry.parentPath, entry.name))
  .filter((file) => { try { return readFileSync(file).includes(text); } catch { return false; } });

function stop(child) {
  if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/t', '/f']);
  else child.kill();
}

// On Windows, the windows open on a desktop of their own, out of sight. SHOW=1 opens them on yours.
function open(args) {
  if (process.platform !== 'win32' || process.env.SHOW) return spawn(app, args, { stdio: 'ignore' });
  return spawn('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(here, 'hidden.ps1'), app, args.map((arg) => `"${arg}"`).join(' ')],
    { stdio: 'ignore', windowsHide: true });
}

async function run(name, port) {
  const file = path.join(here, `${name}.test.cjs`);
  const cwd = path.join(temp, name);
  // Most tests name their own folder; the older ones use "obs".
  const id = /\brun\(\s*'(\w+)'/.exec(readFileSync(file, 'utf8'))?.[1];
  const place = path.join(cwd, id ? `aud/${id}` : 'obs');
  const vault = path.join(place, 'vault');
  const plugin = path.join(vault, '.obsidian/plugins/prose-by-litegral');
  cpSync(path.join(here, 'vault'), vault, { recursive: true });
  mkdirSync(plugin, { recursive: true });
  for (const part of ['main.js', 'manifest.json', 'styles.css']) cpSync(path.join(root, part), path.join(plugin, part));
  writeFileSync(path.join(plugin, 'data.json'), '{"notesPanelAdded": true}');
  mkdirSync(path.join(place, 'ud'));
  writeFileSync(path.join(place, 'ud/obsidian.json'), JSON.stringify({
    updateDisabled: true, vaults: { bbbbbbbbbbbbbb12: { path: vault, ts: 17e11, open: true } },
  }));

  const browser = open([`--user-data-dir=${path.join(place, 'ud')}`, `--remote-debugging-port=${port}`,
    '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding',
    '--disable-features=CalculateNativeWinOcclusion']);
  let output = '';
  const test = spawn(process.execPath, [file], { cwd, env: { ...process.env, PORT: String(port), OBSIDIAN: app } });
  for (const stream of [test.stdout, test.stderr]) stream.on('data', (data) => { output += data; });
  await new Promise((resolve) => { test.on('close', resolve); });
  await new Promise((resolve) => { setTimeout(resolve, 2000); }); // Obsidian saves while it closes
  stop(browser);
  if (LEFTOVERS[name]) for (const found of filesWith(place, LEFTOVERS[name])) output += `\nFAIL private text left in ${found}`;

  const problems = output.split('\n').filter((line) => /^(FAIL|TIMEOUT|ERR|PROBE ERROR|Error)/.test(line));
  const passed = !problems.length && /^ok\b/m.test(output);
  console.log(`${passed ? 'ok  ' : 'FAIL'} ${name}${passed ? '' : `\n${(problems.join('\n') || output).slice(0, 2000)}`}`);
  return passed;
}

const tests = names.map((name, i) => [name, (Number(process.env.FIRST_PORT) || 9500) + i]);
const queue = tests.filter(([name]) => !ALONE.has(name));
let failed = 0;
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  while (queue.length) if (!(await run(...queue.shift()))) failed++;
}));
for (const test of tests) if (ALONE.has(test[0]) && !(await run(...test))) failed++;
if (failed || process.env.KEEP) console.log(`${failed} failed. Screenshots and test vaults are in ${temp}`);
else try { rmSync(temp, { recursive: true, force: true }); } catch { /* still in use */ }
process.exitCode = failed ? 1 : 0;
