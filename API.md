# API.md — публичное API @jason1258t/mc-instance-inspector

## Канонические исходники

Код перенесён из репозитория `tfc-cli` (только чтение):

- `lib/detect.mjs` → `src/detect.mjs`
- `lib/jarid.mjs` → `src/jarid.mjs`

Git-история этих файлов (авторы, даты, сообщения коммитов) перенесена из `tfc-cli` с помощью фильтрации по путям `lib/detect.mjs` и `lib/jarid.mjs`.

## Поддерживаемая версия Node.js

`>=22` (модули используют ESM, `type: "module"` в `package.json`).

## Зависимости

Определение инстансов использует встроенные `node:fs`, `node:os` и `node:path`.
Архивы читает `@jason1258t/mc-resources@0.1.1` с явным лимитом 16 МиБ на каталог, сжатые и распакованные
данные. Инспектор выбирает имена в порядке `wanted` и последнюю запись каждого имени в каталоге.

**Нет зависимостей от:**

- `@tfc/*` пакетов,
- структуры или конфига TFC,
- sibling-источников вне репозитория,
- Firebase.

Пакет собирается и устанавливается из собственного репозитория.

## src/detect.mjs

Поиск папок игры: инстансы лаунчеров, папка сервера, миры, версия Minecraft и загрузчика.

### `isDir(p: string): boolean`

Проверяет, является ли путь директорией. Возвращает `false` при ошибке доступа.

### `isInstance(d: string): boolean`

Папка считается инстансом игры, если в ней есть хотя бы одна из подпапок: `mods/`, `kubejs/`, `config/`.

### `isServerDir(d: string): boolean`

Папка считается папкой сервера, если в ней есть `server.properties`.

### `gameDirOf(dir: string): string | null`

Ищет папку игры внутри инстанса лаунчера (Prism/MultiMC хранят игру в `instances/<имя>/minecraft` или `.minecraft`). Возвращает найденный путь или `null`.

### `defaultMinecraftDir(options?): string`

Возвращает дефолтную папку `.minecraft` в зависимости от платформы (Windows/APPDATA, macOS/Application Support, Linux/.minecraft). Доступны явные `options.home`, `options.platform`, `options.appData`.

### `findInstances(options?): Array<{ name: string, dir: string, launcher: string }>`

Находит инстансы с модами: версии TLauncher в `.minecraft/versions/` и профили лаунчеров (PrismLauncher, MultiMC, Modrinth, Theseus, ATLauncher, CurseForge). Возвращает массив `{ name, dir, launcher }`. Без аргументов сохраняет прежний поиск. Дополнительно к параметрам `defaultMinecraftDir` принимает `xdgDataHome`, `minecraftDir` (включает поиск в `versions/` этого корня) и `launcherRoots` (строковый массив каталогов профилей вместо стандартного списка). По явному `home` или `platform` переменные APPDATA/XDG_DATA_HOME берутся только из явных параметров, не с хоста.

### `installedNeoforge({ instance, launcher }): string | null`

Версия NeoForge профиля: из папки версии (`launcher.mcDir` + `launcher.version`) или из аргументов последнего запуска (`--fml.neoForgeVersion`). Формат `"21.1.248"` или `null`.

### `launchedElsewhere(instance: string): { root: string, version: string, at: number } | null`

Определяет, запущена ли игра не из папки сборки (по `logs/latest.log`). Возвращает `{ root, version, at }` или `null`.

### `levelName(serverDir: string): string | null`

Читает `level-name` из `server.properties`. Остальное содержимое файла не читается (пароли RCON). Возвращает `null` при ошибке.

### `findWorlds(dir: string): Array<{ name: string, dir: string, mtime: number }>`

Миры папки: для сервера — `level-name` из `server.properties`, для клиента — `saves/*`. Отсортировано по времени изменения (сначала новые).

### `detectVersions(instanceDir: string): { mc: string | null, loader: string | null }`

Версия Minecraft и NeoForge: из `mmc-pack.json` (Prism/MultiMC), `<имя>.json` (TLauncher), `minecraftinstance.json` (CurseForge) или из папки `libraries/net/neoforged/neoforge/`. Не найденное — `null`.

## src/jarid.mjs

Чтение id модов из jar-файлов (только оглавление zip и один файл, не весь архив).

### `readZipEntry(file: string, wanted: string[]): Buffer | null`

Читает содержимое файла из zip по центральному каталогу (EOCD). Из нескольких имён `wanted` возвращает первое по порядку `wanted`, а не по порядку в архиве. Поддерживает ZIP32, методы сжатия 0 (хранение) и 8 (deflate), не проверяет CRC. Повтор имени внутри архива выбирает последнюю запись каталога. Неподдерживаемая, слишком большая или повреждённая запись возвращает `null`; ошибка открытия файла не скрывается. Центральный каталог, сжатые данные и распакованная запись ограничены 16 МиБ.

### `modIdsOf(file: string): string[]`

id модов из jar: из `META-INF/neoforge.mods.toml` или `META-INF/mods.toml` (только разделы `[[mods]]`, не `[[dependencies.*]]`). Для модов Fabric через Sinytra Connector — из `fabric.mod.json`. Возвращает `['tfc']` или `[]`.

### `modInfoOf(file: string): { id: string, version: string | null } | null`

id и версия первого мода jar. Версия берется из TOML, а если содержит `${}` — из `META-INF/MANIFEST.MF` (`Implementation-Version`). Возвращает `null`, если мода не найдено.

### `compareVersions(a: string, b: string): number`

Сравнение версий вида `21.1.251`: возвращает `<0`, `0` или `>0`. Хвост вроде `-beta` не учитывается.

### `neoforgeMinOf(file: string): string | null`

Нижняя граница обязательной зависимости от neoforge в jar (версия из `versionRange` обязательного блока `dependencies` с `modId = neoforge`). Формат `"21.1.251"` или `null`.

### `requiredNeoforge(files: string[]): { version: string, by: string[] } | null`

Какой NeoForge нужен набору jar: максимальная нижняя граница среди всех файлов и список файлов, которые требуют эту версию. `null`, если никто не требует версию.

## История изменений (перенесена из tfc-cli)

| Коммитов | Автор                             | Период                  | Файлы                             |
| -------- | --------------------------------- | ----------------------- | --------------------------------- |
| 7        | Jason <ivandomogatskij@gmail.com> | 20.10.2026 – 05.11.2026 | `src/detect.mjs`, `src/jarid.mjs` |

Все коммиты сохранены с исходными авторами, датами и сообщениями.
