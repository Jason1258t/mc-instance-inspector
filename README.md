# mc-instance-inspector

Обнаружение Minecraft-инстансов (папки игр лаунчеров, серверы, миры, версии Minecraft и загрузчика) и чтение метаданных модов из jar-файлов. Node.js 22 или новее, нет runtime-зависимостей — только встроенные модули Node.js.

Имя npm-пакета: `@jason1258t/mc-instance-inspector`.

## Установка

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

// id и версия первого мода jar: { id, version } | null
console.log(modInfoOf('mods/tfc.jar'));

// Сравнение версий загрузчика: <0, 0, >0
console.log(compareVersions('21.1.251', '21.1.248'));

// Какой NeoForge нужен набору jar: { version, by: [...] } | null
console.log(requiredNeoforge(['mods/a.jar', 'mods/b.jar']));
```

## Явные корни и окружение

`findInstances()` без аргументов ищет там же, где раньше. Для переносимых сценариев задайте пути явно:

```js
const instances = findInstances({
  home: '/mnt/backup/player',
  platform: 'linux',
  xdgDataHome: '/mnt/backup/xdg',
  minecraftDir: '/mnt/backup/minecraft',
  launcherRoots: ['/mnt/backup/PrismLauncher/instances'],
});
```

`platform` выбирает раскладку путей, а сами пути используют синтаксис файловой системы текущего процесса. Для Windows можно передать явный `appData`. При указанном `home` или `platform` переменные хоста `APPDATA` и `XDG_DATA_HOME` не переопределяют явно выбранное окружение. `launcherRoots` заменяет стандартный список: каждый путь ведёт к каталогу профилей, пустой список отключает этот поиск. `minecraftDir` задаёт отдельно корень, где проверяется `versions/`.

## Границы API

- Синтетически проверены раскладки macOS, Linux и Windows, Prism/MultiMC, Modrinth, ATLauncher и `.minecraft/versions`. Это проверка форматов и путей, не запуск каждого лаунчера на его ОС.
- TOML парсится частично. `modIdsOf` читает простые `modId` из секций `[[mods]]`; проверка NeoForge учитывает простые обязательные блоки `dependencies`. Для Fabric из `fabric.mod.json` берётся ID, а не версия.
- JAR-сканирование читает центральный каталог и только выбранную запись ZIP32 (stored/deflate). По 16 МиБ максимум для каталога и записи, в том числе распакованной. ZIP64, шифрование, архивы на нескольких дисках и проверка CRC не поддерживаются.
- Битые или отсутствующие метаданные мода возвращают `null` или `[]` у `mod*Of`. Версия Minecraft может выводиться эвристически из имени NeoForge.
- Граница с [mc-resources](https://github.com/Jason1258t/mc-resources): там общий доступ к записям ресурсов и ZIP64; здесь ограниченное чтение одного метафайла. Прямой вызов `zipEntries`/`zipRead` из 0.1.0 не сохраняет пределы выделения памяти и выхода deflate, поэтому такой переход отложен до общего API с лимитами и проверки совместимости.

Разработка и проверка: `npm ci`, `npm run check`, `npm pack --dry-run`. Сборка не требуется: пакет содержит ESM-модули.

## Лицензия и происхождение

Наш код — [MIT](LICENSE). Код перенесён из репозитория `tfc-cli` (`lib/detect.mjs`, `lib/jarid.mjs`) с отфильтрованной Git-историей — см. [SOURCE.md](SOURCE.md). Сторонних зависимостей нет — см. [NOTICE](NOTICE). Ресурсы Minecraft и модов в пакет не включаются.
