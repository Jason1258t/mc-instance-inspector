# mc-instance-inspector

Обнаружение Minecraft-инстансов (папки игр лаунчеров, серверы, миры, версии Minecraft и загрузчика) и чтение метаданных модов из jar-файлов. Node.js 22 или новее, нет runtime-зависимостей — только встроенные модули Node.js.

Имя npm-пакета: `@jason1258t/mc-instance-inspector`.

## Установка

Пакет пока не опубликован (`private: true`). После публикации:

```sh
npm install @jason1258t/mc-instance-inspector
```

## API

Полное публичное API — в [API.md](API.md). Пакет экспортирует ESM-модули:

- `@jason1258t/mc-instance-inspector` — всё из `src/detect.mjs` и `src/jarid.mjs`
- `@jason1258t/mc-instance-inspector/detect` — только `src/detect.mjs`
- `@jason1258t/mc-instance-inspector/jarid` — только `src/jarid.mjs`

## Поддерживаемые платформы и лаунчеры

ОС: Windows, macOS, Linux.

Лаунчеры и способы размещения инстансов:

- Prism / PrismLauncher (`instances/*/minecraft` или `.minecraft`)
- MultiMC (`instances/*/minecraft` или `.minecraft`)
- Modrinth App (`profiles/*`)
- Theseus (`com.modrinth.theseus/profiles/*`)
- ATLauncher (`instances/*`)
- CurseForge (`curseforge/minecraft/Instances/*`)
- TLauncher и официальный лаунчер — папка `.minecraft` и `versions/<имя>` рядом с ней
- Папка сервера с `server.properties`

Загрузчики: NeoForge и Fabric (через `fabric.mod.json`, в т.ч. моды Fabric через Sinytra Connector).

## Примеры использования

```js
import { findInstances } from '@jason1258t/mc-instance-inspector/detect';
import { modIdsOf, modInfoOf, compareVersions, requiredNeoforge } from '@jason1258t/mc-instance-inspector/jarid';

// Все инстансы с модами: [{ name, dir, launcher }]
for (const instance of findInstances()) {
  console.log(instance.name, instance.dir, instance.launcher);
}

// id модов из jar: ['tfc'] или []
console.log(modIdsOf('mods/tfc.jar'));

// id и versione первого мода jar: { id, version } | null
console.log(modInfoOf('mods/tfc.jar'));

// Сравнение версий загрузчика: <0, 0, >0
console.log(compareVersions('21.1.251', '21.1.248'));

// Какой NeoForge нужен набору jar: { version, by: [...] } | null
console.log(requiredNeoforge(['mods/a.jar', 'mods/b.jar']));
```

## Границы API (не скрытые случаи)

В первом выпуске не покрыто (осознанно):

- TOML парсит только простые секции `[[mods]]` и `modId`/`version`; разделы `[[dependencies.*]]` игнорируются при сборе id модов, а при поиск обязательной зависимости NeoForge читаются только блоки `dependencies` с `modId = neoforge`.
- ZIP64 архивы не поддерживаются (читывается центральный каталог через EOCD尾部).
- Битые или отсутствующие метаданные мода возвращают `null` или `[]` без ошибки.
- Версия Minecraft выводится эвристически из имени загрузчика NeoForge (21.1.x → 1.21.1), когда данные отсутствуют.

Разработка и проверка: `npm ci`, `npm run check`, `npm pack --dry-run`. Сборка не требуется: пакет содержит ESM-модули.

## Лицензия и происхождение

Наш код — [MIT](LICENSE). Код перенесён из репозитория `tfc-cli` (`lib/detect.mjs`, `lib/jarid.mjs`) с отфильтрованной Git-историей — см. [SOURCE.md](SOURCE.md). Сторонних зависимостей нет — см. [NOTICE](NOTICE). Ресурсы Minecraft и модов в пакет не включаются.
