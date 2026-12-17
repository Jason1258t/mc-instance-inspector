import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { defaultMinecraftDir, detectVersions, findInstances, installedNeoforge } from '../src/detect.mjs';
import { modIdsOf, modInfoOf, readZipEntry, requiredNeoforge } from '../src/jarid.mjs';

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mc-instance-inspector-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function mods(dir) {
  fs.mkdirSync(path.join(dir, 'mods'), { recursive: true });
  return dir;
}

function crc32(buf) {
  let crc = ~0;
  for (const byte of buf) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

/** Минимальный ZIP32 из своих текстовых данных, без реальных модов/игровых ресурсов. */
function zip(file, entries) {
  const local = [];
  const central = [];
  let off = 0;
  for (const [filename, value, method = 0] of entries) {
    const name = Buffer.from(filename);
    const raw = Buffer.isBuffer(value) ? value : Buffer.from(value);
    const data = method === 8 ? deflateRawSync(raw) : raw;
    const crc = crc32(raw);
    const entry = Buffer.alloc(30);
    entry.writeUInt32LE(0x04034b50);
    entry.writeUInt16LE(20, 4);
    entry.writeUInt16LE(method, 8);
    entry.writeUInt32LE(crc, 14);
    entry.writeUInt32LE(data.length, 18);
    entry.writeUInt32LE(raw.length, 22);
    entry.writeUInt16LE(name.length, 26);
    local.push(entry, name, data);
    const index = Buffer.alloc(46);
    index.writeUInt32LE(0x02014b50);
    index.writeUInt16LE(20, 4);
    index.writeUInt16LE(20, 6);
    index.writeUInt16LE(method, 10);
    index.writeUInt32LE(crc, 16);
    index.writeUInt32LE(data.length, 20);
    index.writeUInt32LE(raw.length, 24);
    index.writeUInt16LE(name.length, 28);
    index.writeUInt32LE(off, 42);
    central.push(index, name);
    off += entry.length + name.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(
    central.reduce((n, part) => n + part.length, 0),
    12,
  );
  end.writeUInt32LE(off, 16);
  fs.writeFileSync(file, Buffer.concat([...local, ...central, end]));
}

test('явные каталоги трёх платформ, лаунчеры и сохранение дефолтов', (t) => {
  const root = fixture(t);
  const mac = path.join(root, 'mac');
  const appSupport = path.join(mac, 'Library', 'Application Support');
  const prism = mods(path.join(appSupport, 'PrismLauncher', 'instances', 'Prism fixture', 'minecraft'));
  const multi = mods(path.join(appSupport, 'MultiMC', 'instances', 'Multi fixture', '.minecraft'));
  const ignored = path.join(appSupport, 'PrismLauncher', 'instances', '.hidden');
  mods(ignored);
  assert.deepEqual(findInstances({ home: mac, platform: 'darwin' }), [
    { name: 'Prism fixture', dir: prism, launcher: 'PrismLauncher' },
    { name: 'Multi fixture', dir: multi, launcher: 'MultiMC' },
  ]);
  assert.equal(defaultMinecraftDir({ home: mac, platform: 'darwin' }), path.join(appSupport, 'minecraft'));

  const linux = path.join(root, 'linux');
  const xdg = path.join(root, 'xdg');
  const modrinth = mods(path.join(xdg, 'ModrinthApp', 'profiles', 'Modrinth fixture'));
  const at = mods(path.join(xdg, 'ATLauncher', 'instances', 'AT fixture'));
  const flatpak = mods(
    path.join(
      linux,
      '.var',
      'app',
      'org.prismlauncher.PrismLauncher',
      'data',
      'PrismLauncher',
      'instances',
      'Flatpak fixture',
    ),
  );
  assert.deepEqual(findInstances({ home: linux, platform: 'linux', xdgDataHome: xdg }), [
    { name: 'Modrinth fixture', dir: modrinth, launcher: 'ModrinthApp' },
    { name: 'AT fixture', dir: at, launcher: 'ATLauncher' },
    { name: 'Flatpak fixture', dir: flatpak, launcher: 'PrismLauncher' },
  ]);
  assert.equal(defaultMinecraftDir({ home: linux, platform: 'linux' }), path.join(linux, '.minecraft'));

  const win = path.join(root, 'win');
  const roaming = path.join(win, 'AppData', 'Roaming');
  const versions = path.join(roaming, '.minecraft', 'versions');
  const tfixture = mods(path.join(versions, 'TLauncher fixture'));
  assert.equal(defaultMinecraftDir({ home: win, platform: 'win32' }), path.join(roaming, '.minecraft'));
  assert.deepEqual(findInstances({ home: win, platform: 'win32' }), [
    { name: 'TLauncher fixture', dir: tfixture, launcher: 'TLauncher / .minecraft' },
  ]);
  const customRoaming = path.join(root, 'roaming');
  assert.equal(
    defaultMinecraftDir({ home: win, platform: 'win32', appData: customRoaming }),
    path.join(customRoaming, '.minecraft'),
  );

  const portable = path.join(root, 'portable', 'profiles');
  const instance = mods(path.join(portable, 'Standalone'));
  assert.deepEqual(
    findInstances({ home: win, platform: 'win32', minecraftDir: path.join(root, 'unused'), launcherRoots: [portable] }),
    [{ name: 'Standalone', dir: instance, launcher: 'portable' }],
  );
  assert.deepEqual(
    findInstances({ home: win, platform: 'win32', minecraftDir: path.join(root, 'unused'), launcherRoots: [] }),
    [],
  );
  const home = os.homedir();
  const native = {
    win32: path.join(process.env.APPDATA || path.join(home, 'AppData', 'Roaming'), '.minecraft'),
    darwin: path.join(home, 'Library', 'Application Support', 'minecraft'),
  };
  assert.equal(defaultMinecraftDir(), native[process.platform] ?? path.join(home, '.minecraft'));
});

test('NeoForge из Prism, TLauncher и журнала; повреждённые или отсутствующие метаданные', (t) => {
  const root = fixture(t);
  const prism = mods(path.join(root, 'prism', 'minecraft'));
  fs.writeFileSync(
    path.join(path.dirname(prism), 'mmc-pack.json'),
    JSON.stringify({
      components: [
        { uid: 'net.minecraft', version: '1.21.1' },
        { uid: 'net.neoforged', version: '21.1.248' },
      ],
    }),
  );
  assert.deepEqual(detectVersions(prism), { mc: '1.21.1', loader: 'neoforge-21.1.248' });

  const profile = mods(path.join(root, 'versions', 'tlauncher'));
  fs.writeFileSync(
    path.join(profile, 'tlauncher.json'),
    JSON.stringify({
      inheritsFrom: 'neoforge-21.1.251',
      arguments: { game: [{ values: ['--fml.mcVersion', '1.21.1'] }] },
    }),
  );
  assert.deepEqual(detectVersions(profile), { mc: '1.21.1', loader: 'neoforge-21.1.251' });
  assert.equal(installedNeoforge({ instance: root, launcher: { mcDir: root, version: 'tlauncher' } }), '21.1.251');

  const broken = mods(path.join(root, 'broken'));
  fs.writeFileSync(path.join(broken, 'minecraftinstance.json'), '{');
  assert.deepEqual(detectVersions(broken), { mc: null, loader: null });
  assert.deepEqual(detectVersions(path.join(root, 'absent')), { mc: null, loader: null });
  fs.mkdirSync(path.join(broken, 'logs'));
  fs.writeFileSync(
    path.join(broken, 'logs', 'latest.log'),
    'ModLauncher running: args [--fml.neoForgeVersion, 21.1.201]',
  );
  assert.equal(installedNeoforge({ instance: broken }), '21.1.201');
});

test('в ZIP32 сохраняются приоритет метаданных, дефлейт и дубликаты mod id между JAR', (t) => {
  const root = fixture(t);
  const a = path.join(root, 'first.jar');
  const b = path.join(root, 'old-name.jar');
  zip(a, [
    ['META-INF/mods.toml', '[[mods]]\nmodId = "wrong"\nversion = "1"'],
    [
      'META-INF/neoforge.mods.toml',
      '[[mods]]\nmodId = "same"\nversion = "${file.jarVersion}"\n[[dependencies.same]]\nmodId = "neoforge"\ntype = "required"\nversionRange = "[21.1.251,)"',
      8,
    ],
    ['META-INF/MANIFEST.MF', 'Implementation-Version: 2.0\n'],
  ]);
  zip(b, [
    ['META-INF/mods.toml', '[[mods]]\nmodId = "firstEntry"\nversion = "1"'],
    ['META-INF/mods.toml', '[[mods]]\nmodId = "same"\nversion = "1"'],
  ]);
  assert.deepEqual([a, b].map(modIdsOf), [['same'], ['same']]);
  assert.deepEqual(modInfoOf(a), { id: 'same', version: '2.0' });
  assert.deepEqual(modInfoOf(b), { id: 'same', version: '1' });
  assert.deepEqual(requiredNeoforge([a, b]), { version: '21.1.251', by: ['first.jar'] });
  assert.equal(readZipEntry(a, ['missing']), null);
  assert.match(readZipEntry(a, ['META-INF/mods.toml', 'META-INF/neoforge.mods.toml']).toString(), /wrong/);

  const fabric = path.join(root, 'fabric.jar');
  zip(fabric, [['fabric.mod.json', '{"id":"fabric_fixture"}', 8]]);
  assert.deepEqual(modIdsOf(fabric), ['fabric_fixture']);
  assert.equal(modInfoOf(fabric), null);
});

test('нет метаданных, битый ZIP и обычный файл за пределом размера обрабатываются предсказуемо', (t) => {
  const root = fixture(t);
  const plain = path.join(root, 'plain.jar');
  const empty = path.join(root, 'empty.jar');
  const missing = path.join(root, 'missing.jar');
  const big = path.join(root, 'oversize.jar');
  fs.writeFileSync(plain, 'not a ZIP');
  zip(empty, [['META-INF/fabric.mod.json', '{}']]);
  zip(big, [['META-INF/mods.toml', Buffer.alloc(16 * 1024 * 1024 + 1, 0x20)]]);
  for (const file of [plain, empty, missing, big]) {
    assert.deepEqual(modIdsOf(file), []);
    assert.equal(modInfoOf(file), null);
  }
  assert.equal(readZipEntry(big, ['META-INF/mods.toml']), null);
  assert.equal(readZipEntry(plain, ['META-INF/mods.toml']), null);
  assert.throws(() => readZipEntry(missing, ['META-INF/mods.toml']), { code: 'ENOENT' });
});
