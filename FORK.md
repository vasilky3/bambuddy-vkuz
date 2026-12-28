# vkuz

Форк [maziggy/bambuddy](https://github.com/maziggy/bambuddy). Репозиторий: [vasilky3/vkuz](https://github.com/vasilky3/vkuz).

Патч сервиса — ветка `vkuz`: Z-offset на отправляемой пластине, поле в ответе принтера и одна перезапись plate/G-code. Workflow и суффикс версии в эту ветку не входят, поэтому rebase на `maziggy/main` их не проигрывает.

Сборка — ветка `vkuz-ops`. Это один коммит поверх `vkuz`: этот файл, `.github/workflows/vkuz.yml`, `docker-compose.override.yml` и строка `APP_VERSION` вида `<номер автора>-vkuz`. Workflow собирает этот коммит заново после rebase и сам дописывает суффикс. `GITHUB_REPO` остаётся `maziggy/bambuddy`, чтобы баннер видел релизы автора.

Сделайте `vkuz-ops` веткой по умолчанию: Settings → General → Default branch. Понедельничный запуск GitHub читает workflow только оттуда.

`main` только перематывается на `maziggy/main`.

## Обновление контейнера

Образ: `ghcr.io/vasilky3/vkuz:stable`. Номерной тег совпадает с `APP_VERSION` на `vkuz-ops` (сейчас `1.4.0-vkuz`). Сборка публикует `linux/amd64` и `linux/arm64`.

`docker-compose.override.yml` подменяет только `image`. Compose подхватывает файл с таким именем сам, `docker-compose.yml` автора не меняется. На уже запущенной машине этот override кладётся в каталог, откуда сейчас запущен compose.

```bash
docker compose pull && docker compose up -d
```

Каталог `data` остаётся. Колонка `z_offset_correction` добавляется при старте. Если пакет GHCR закрытый, на сервере один раз `docker login ghcr.io`.

Кнопка обновления в Docker ничего не применяет: страница настроек показывает ту же команду. Новый код появится, когда workflow ветки `vkuz-ops` запушит свежий `:stable`.

Суффикс `-vkuz` содержит буквы, поэтому проверка обновлений считает эту сборку предварительной относительно номера автора и может предлагать его релиз, пока не выйдет номер новее. В Docker это только текст.

## Если workflow остановился

По понедельникам workflow перематывает `main`, делает rebase только `vkuz` и заново кладёт один коммит на `vkuz-ops`. Если новых коммитов нет, тесты и сборка не запускаются. Push в `vkuz-ops` и ручной запуск собирают образ и без новых коммитов автора. Push только в `vkuz` workflow не стартует: файла workflow в том коммите нет.

Токен job не может менять файлы в `.github/workflows`. Если автор поменял свой CI, перемотка `main` не проходит, открывается issue, а rebase `vkuz` и образ всё равно идут от `maziggy/main`. В этом случае ветки сборки остаются без изменений. Если GitHub по той же причине отклонит теги, они останутся доступны локально для тестов. Чтобы перемотку делал workflow, положите в секрет репозитория `WORKFLOW_TOKEN` классический PAT со scope `workflow`.

Патч сервиса коммитьте в `vkuz`. Файлы форка — в `vkuz-ops`. Следующий запуск оставит на `vkuz-ops` workflow, `FORK.md`, override, суффикс версии и патч сравнения версий с тестами.

При конфликте образ не пушится и открывается issue со списком файлов. Заново посадить `PlateGcode3mf` и `apply_z_offset` на актуальный вызов `inject_gcode_into_3mf` и force-push `vkuz`. Суффикс версии workflow запишет сам.

Локальную копию после переписывания истории обновите так: `git fetch origin`, затем `git reset --hard origin/vkuz` или `git reset --hard origin/vkuz-ops`.
