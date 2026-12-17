/**
 * id модов в jar — из META-INF/neoforge.mods.toml (или mods.toml). Нужен, чтобы после обновления мода не осталось
 * старого jar с тем же id под другим именем: два jar одного мода — игра не запустится.
 * Читает из zip только оглавление и один файл, а не весь jar.
 */
import fs from 'node:fs';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';

const NAMES = ['META-INF/neoforge.mods.toml', 'META-INF/mods.toml'];
const FABRIC = ['fabric.mod.json'];

// Только ZIP32. Не выделяем память по размеру из архива без проверки файла и фиксированного предела.
const MAX_DIRECTORY_BYTES = 16 * 1024 * 1024;
const MAX_ENTRY_BYTES = 16 * 1024 * 1024;

function readAt(fd, pos, len) {
  const buf = Buffer.alloc(len);
  let done = 0;
  while (done < len) {
    const n = fs.readSync(fd, buf, done, len - done, pos + done);
    if (!n) return null;
    done += n;
  }
  return buf;
}

function endRecord(tail) {
  if (!tail) return -1;
  for (let p = tail.length - 22; p >= 0; p--) {
    if (tail.readUInt32LE(p) === 0x06054b50 && p + 22 + tail.readUInt16LE(p + 20) === tail.length) return p;
  }
  return -1;
}

/** Содержимое файла из zip или null; из нескольких имён — первое по порядку wanted, а не по порядку в архиве. */
export function readZipEntry(file, wanted) {
  const fd = fs.openSync(file, 'r');
  try {
    const stats = fs.fstatSync(fd);
    if (!stats.isFile()) return null;
    const tailLen = Math.min(stats.size, 65557);
    const tailOff = stats.size - tailLen;
    const tail = readAt(fd, tailOff, tailLen);
    const eocd = endRecord(tail);
    if (eocd < 0 || tail.readUInt16LE(eocd + 4) || tail.readUInt16LE(eocd + 6)) return null;
    const count = tail.readUInt16LE(eocd + 10);
    if (count === 0xffff || count !== tail.readUInt16LE(eocd + 8)) return null;
    const cdSize = tail.readUInt32LE(eocd + 12);
    const cdOffset = tail.readUInt32LE(eocd + 16);
    if (cdSize > MAX_DIRECTORY_BYTES || cdOffset + cdSize > tailOff + eocd) return null;
    const cd = readAt(fd, cdOffset, cdSize);
    if (!cd) return null;
    const found = new Map();
    const names = new Set(wanted);
    let p = 0;
    for (let i = 0; i < count; i++) {
      if (p + 46 > cd.length || cd.readUInt32LE(p) !== 0x02014b50) return null;
      const nameStart = p + 46;
      const nameEnd = nameStart + cd.readUInt16LE(p + 28);
      const next = nameEnd + cd.readUInt16LE(p + 30) + cd.readUInt16LE(p + 32);
      if (next > cd.length || cd.readUInt16LE(p + 34)) return null;
      const name = cd.toString('utf8', nameStart, nameEnd);
      if (names.has(name)) {
        found.set(name, {
          flags: cd.readUInt16LE(p + 8),
          method: cd.readUInt16LE(p + 10),
          compSize: cd.readUInt32LE(p + 20),
          size: cd.readUInt32LE(p + 24),
          local: cd.readUInt32LE(p + 42),
        });
      }
      p = next;
    }
    for (const name of wanted) {
      const e = found.get(name);
      if (!e) continue;
      const { flags, method, compSize, size, local } = e;
      if (
        flags & 1 ||
        (method !== 0 && method !== 8) ||
        compSize > MAX_ENTRY_BYTES ||
        size > MAX_ENTRY_BYTES ||
        local + 30 > cdOffset
      )
        return null;
      const lh = readAt(fd, local, 30);
      if (!lh || lh.readUInt32LE(0) !== 0x04034b50 || lh.readUInt16LE(6) & 1 || lh.readUInt16LE(8) !== method)
        return null;
      const dataStart = local + 30 + lh.readUInt16LE(26) + lh.readUInt16LE(28);
      if (dataStart + compSize > cdOffset) return null;
      const data = readAt(fd, dataStart, compSize);
      if (!data) return null;
      try {
        const buf = method === 0 ? data : inflateRawSync(data, { maxOutputLength: Math.max(size, 1) });
        return buf.length === size ? buf : null;
      } catch {
        return null;
      }
    }
    return null;
  } finally {
    fs.closeSync(fd);
  }
}

/** id модов из jar: ['tfc'] или [] (не мод или не прочитался). Только разделы [[mods]], не [[dependencies.*]] */
export function modIdsOf(file) {
  try {
    const toml = readZipEntry(file, NAMES)?.toString('utf8');
    if (toml) {
      const ids = [];
      let inMods = false;
      for (const line of toml.split(/\r?\n/)) {
        const head = /^\s*\[\[?\s*([^\]]+?)\s*\]\]?/.exec(line);
        if (head) inMods = head[1] === 'mods';
        const m = inMods && /^\s*modId\s*=\s*["']([a-z0-9_.-]+)["']/i.exec(line);
        if (m) ids.push(m[1]);
      }
      return ids;
    }
    // Мод Fabric через Sinytra Connector
    const fabric = readZipEntry(file, FABRIC)?.toString('utf8');
    const id = fabric && JSON.parse(fabric).id;
    return typeof id === 'string' ? [id] : [];
  } catch {
    return [];
  }
}

/**
 * id и версия первого мода jar: { id, version } или null. Версия `${file.jarVersion}` — из MANIFEST.MF
 * (Implementation-Version), как её подставляет NeoForge.
 */
export function modInfoOf(file) {
  try {
    const toml = readZipEntry(file, NAMES)?.toString('utf8');
    if (!toml) return null;
    let inMods = false;
    let id = null;
    let version = null;
    for (const line of toml.split(/\r?\n/)) {
      const head = /^\s*\[\[?\s*([^\]]+?)\s*\]\]?/.exec(line);
      if (head) {
        // Первый [[mods]] прочитан — дальше другие разделы (или второй мод)
        if (id) break;
        inMods = head[1] === 'mods';
        continue;
      }
      if (!inMods) continue;
      id ??= /^\s*modId\s*=\s*["']([a-z0-9_.-]+)["']/i.exec(line)?.[1] ?? null;
      version ??= /^\s*version\s*=\s*["']([^"']+)["']/i.exec(line)?.[1] ?? null;
    }
    if (version?.includes('${')) {
      const mf = readZipEntry(file, ['META-INF/MANIFEST.MF'])?.toString('utf8') ?? '';
      version = /^Implementation-Version:\s*(\S+)/m.exec(mf)?.[1] ?? null;
    }
    return id ? { id, version } : null;
  } catch {
    return null;
  }
}

/** Сравнение версий вида 21.1.251: <0, 0, >0 (хвост вроде -beta не учитываем) */
export function compareVersions(a, b) {
  const nums = (v) => String(v).split('-')[0].split('.').map(Number);
  const [x, y] = [nums(a), nums(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d) return d;
  }
  return 0;
}

/** Нижняя граница обязательной зависимости от neoforge в jar: «21.1.251» или null */
export function neoforgeMinOf(file) {
  try {
    const toml = readZipEntry(file, NAMES)?.toString('utf8');
    if (!toml) return null;
    let best = null;
    for (const block of toml.split(/^\s*\[\[?/m).slice(1)) {
      if (!block.startsWith('dependencies') || !/^\s*modId\s*=\s*["']neoforge["']/m.test(block)) continue;
      if (/^\s*type\s*=\s*["'](optional|discouraged|incompatible)["']/im.test(block)) continue;
      if (/^\s*mandatory\s*=\s*false/m.test(block)) continue;
      const min = /^\s*versionRange\s*=\s*["'][[(]\s*(\d+(?:\.\d+)+)/m.exec(block)?.[1];
      if (min && (!best || compareVersions(min, best) > 0)) best = min;
    }
    return best;
  } catch {
    return null;
  }
}

/** Какой NeoForge нужен набору jar: { version, by: [имена файлов] } или null, если никто не требует версию */
export function requiredNeoforge(files) {
  let need = null;
  for (const file of files) {
    const min = neoforgeMinOf(file);
    if (!min) continue;
    const d = need ? compareVersions(min, need.version) : 1;
    if (d > 0) need = { version: min, by: [path.basename(file)] };
    else if (d === 0) need.by.push(path.basename(file));
  }
  return need;
}
