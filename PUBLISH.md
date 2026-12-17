# PUBLISH.md — инструкция публикации @jason1258t/mc-instance-inspector (задача #891)

Только описание процедуры. Не выполнять в рамках задачи #890: не публиковать npm, не создавать GitHub Release, не пушить, не изменять основной checkout. Выполняется отдельной задачей #891.

## Предпроверки (обязательны перед началом)

1. `npm run check` пройден (линтер `oxlint src`, форматтер `prettier --check .`, импорт `./src/index.mjs`).
2. `npm pack --dry-run` показывает ровно файлы из поля `files` в `package.json` — 8 файлов:
   `API.md`, `LICENSE`, `NOTICE`, `README.md`, `package.json`, `src/detect.mjs`, `src/index.mjs`, `src/jarid.mjs`.
3. Tarball-кандидат `jason1258t-mc-instance-inspector-0.1.0.tgz` устанавливается чисто (проверено в подзадаче 3: `npm install <tarball>` в изолированной папке, 0 уязвимостей, все экспорты работают).
4. В `package.json` ещё стоит `"private": true`.
5. Опубликованное имя: `@jason1258t/mc-instance-inspector`, версия `0.1.0`, репозиторий:
   https://github.com/Jason1258t/mc-instance-inspector

## Шаг 1. Проверить аутентификацию npm

```sh
npm whoami
npm access list-packages @jason1258t   # опционально: подтвердить доступ к scope @jason1258t
```

Требуется активная сессия npm с доступом к scope `@jason1258t`.

## Шаг 2. Снять флаг `private: true` в `package.json`

Изменить `"private": true` на `"private": false` (или удалить поле).
Оставить `"publishConfig": { "access": "public" }` без изменений.

## Шаг 3. Упаковать и проверить содержимое `.tgz`

```sh
npm pack
tar tzf jason1258t-mc-instance-inspector-0.1.0.tgz
```

Ожидается 8 файлов под префиксом `package/`:
`package/LICENSE`, `package/NOTICE`, `package/package.json`, `package/API.md`,
`package/README.md`, `package/src/detect.mjs`, `package/src/index.mjs`, `package/src/jarid.mjs`.

## Шаг 4. Опубликовать на npm (public access)

```sh
npm publish
```

## Шаг 5. Git-тег и пуш

```sh
git tag v0.1.0
git push origin main
git push origin v0.1.0
```

## Шаг 6. GitHub Release

Создать GitHub Release от тега `v0.1.0` в репозитории
https://github.com/Jason1258t/mc-instance-inspector
с прикреплённым файлом `jason1258t-mc-instance-inspector-0.1.0.tgz`.

## Что не делать в задаче #890

- `npm publish` и любая публикация на npm — только задача #891.
- `deploy:site`, установка или перезапуск production, изменение хостовых конфигов.
- Коммит tarball (`*.tgz` занесён в `.gitignore`).
- Создание обязательной зависимости потребителя от неопубликованного пакета (интеграция потребителя — задача #892, после релиза).
