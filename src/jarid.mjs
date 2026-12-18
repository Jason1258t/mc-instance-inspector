/**
 * id модов в jar — из META-INF/neoforge.mods.toml (или mods.toml). Нужен, чтобы после обновления мода не осталось
 * старого jar с тем же id под другим именем: два jar одного мода — игра не запустится.
 * Читает из zip только оглавление и один файл, а не весь jar.
 */
import { zipEntries, zipRead } from '@jason1258t/mc-resources';
import path from 'node:path';

const NAMES = ['META-INF/neoforge.mods.toml', 'META-INF/mods.toml'];
const FABRIC = ['fabric.mod.json'];
const METADATA_LIMITS = Object.freeze({ maxBytes: 16 * 1024 * 1024 });

/** Содержимое первого подходящего имени в wanted; повторную запись имени берём последней. */
export function readZipEntry(file, wanted) {
  try {
    const names = new Set(wanted);
    const found = new Map(
      zipEntries(file, METADATA_LIMITS)
        .filter((entry) => names.has(entry.name))
        .map((entry) => [entry.name, entry]),
    );
    for (const name of wanted) {
      const entry = found.get(name);
      if (entry) return zipRead(file, entry, METADATA_LIMITS);
    }
    return null;
  } catch (error) {
    // Ошибки открытия по-прежнему видны прямому вызову; функции mod* возвращают пустой результат.
    if (['ENOENT', 'EACCES', 'EPERM', 'ENOTDIR'].includes(error?.code)) throw error;
    return null;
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
