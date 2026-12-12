# Деплой на Render

Інструкція, як розгорнути API і веб-додаток PROFIT Pig на [Render](https://render.com) з файлу `render.yaml` (Render Blueprint).

## Що створюється

| Ресурс | Тип Render | План | Що робить |
|---|---|---|---|
| `profit-pig-db` | PostgreSQL 17 | free | База даних (регіон Frankfurt) |
| `profit-pig-api` | Web Service (Docker) | free | NestJS API + Python-воркер `profit_analytics` в одному контейнері |
| `profit-pig-web` | Web Service (Node 22) | free | Next.js застосунок для фермера (`apps/web`) |

Веб-сервер звертається до API за його публічною адресою: Render передає її у змінну `API_HOST` (це `RENDER_EXTERNAL_HOSTNAME` сервісу API). Браузер бачить лише веб-додаток, тому CORS не потрібен.

Під час кожного запуску контейнер виконує `prisma migrate deploy` і `prisma db seed` (обидва безпечно запускати повторно), а потім стартує API. На безкоштовному плані Render немає `preDeployCommand`, тому міграції йдуть у `docker-entrypoint.sh`.

## Крок за кроком

1. Змерджи PR з `render.yaml` у `main` (Render читає Blueprint з гілки, яку ти вкажеш, зазвичай `main`).
2. Відкрий [Render Dashboard](https://dashboard.render.com) → **New** → **Blueprint**.
3. Підключи GitHub, якщо ще не підключений, і дай Render доступ до репозиторію `dmitruz/profit-pig` (можна вибрати лише цей репозиторій).
4. Вибери репозиторій `dmitruz/profit-pig`, гілку `main`. Render знайде `render.yaml` і покаже список ресурсів: `profit-pig-db` та `profit-pig-api`.
5. Дай Blueprint назву (наприклад, `profit-pig`) і натисни **Deploy Blueprint** (або **Apply**).
6. Зачекай. Спочатку створиться база, потім збереться Docker-образ API (перша збірка займає 5–10 хвилин).
7. Коли статус `profit-pig-api` стане **Live**, відкрий у браузері:
   `https://profit-pig-api.onrender.com/api/v1/health`
   (точна адреса показана вгорі сторінки сервісу; якщо назва зайнята, Render додасть суфікс). Відповідь має бути `{"status":"ok","database":"ok"}`.
   Render сам перевіряє `/api/v1/health/ready` (база + Python-воркер): якщо воркер не стартує, деплой не стане Live.
   Логи в Render (вкладка **Logs**) у форматі JSON, кожен запит має `requestId`; той самий id є в заголовку відповіді `x-request-id`.

## Додати веб-додаток до вже створеного Blueprint

Якщо Blueprint уже працює (API Live), після мерджу PR з новим `render.yaml`:

1. Render Dashboard → **Blueprints** → `profit-pig`.
2. Якщо Render не застосував зміни сам, натисни **Manual Sync** (або **Sync**). Він покаже новий ресурс `profit-pig-web`. Підтвердь.
3. Зачекай, поки `profit-pig-web` стане **Live** (збірка 3–5 хвилин). Адреса буде вгорі сторінки сервісу, наприклад `https://profit-pig-web.onrender.com`.
4. Відкрий її: з'явиться сторінка входу. Натисни **Create an account** і зареєструйся (пароль від 10 символів).

Перший вхід після простою може тривати до 1–2 хвилин: на free-плані засинають і веб, і API.

## Змінні середовища

Задаються автоматично з `render.yaml`, вручну нічого вводити не потрібно:

| Змінна | Звідки |
|---|---|
| `DATABASE_URL` | Внутрішній рядок підключення до `profit-pig-db` |
| `JWT_SECRET` | Render генерує випадковий ключ (256 біт) один раз |
| `JWT_EXPIRES_IN_SECONDS` | `3600` |
| `INTELLIGENCE_TIMEOUT_MS` | `30000` (більше, ніж локально, бо free-інстанс повільний) |
| `PORT` | Render задає сам, API його читає |
| `INTELLIGENCE_PYTHON` | Зашитий у Dockerfile: `/opt/venv/bin/python` |
| `API_HOST` (web) | Публічна адреса `profit-pig-api`, з `render.yaml` |
| `NODE_VERSION` (web) | `22` |

## Перевірка API (приклад)

```bash
API=https://profit-pig-api.onrender.com/api/v1

# реєстрація (отримаєш accessToken)
curl -X POST $API/auth/register -H 'content-type: application/json' \
  -d '{"email":"you@example.com","password":"a-long-password-123","name":"Dmytro"}'

# створити ферму
curl -X POST $API/farms -H "authorization: Bearer <accessToken>" \
  -H 'content-type: application/json' -d '{"name":"Demo farm"}'
```

## Обмеження безкоштовного плану

- **API засинає** після 15 хвилин без запитів. Перший запит після цього чекає ~1 хвилину, поки контейнер прокинеться.
- **Безкоштовна база видаляється**: вона діє 30 днів від створення, потім є 14 днів, щоб перейти на платний план, інакше дані зникнуть. Бекапів на free немає. Для демо це ок, для реальних даних ферми потрібен платний план.
- **Диск контейнера тимчасовий**: файли Excel-імпорту (`UPLOAD_DIR`) зникають при перезапуску чи засинанні. Тож завантаження → перегляд → підтвердження імпорту треба робити за один захід. Пізніше файли варто зберігати в S3 або подібному сховищі.
- **512 MB RAM** на free-інстансі. Для поточного API цього вистачає.

## Автодеплой

`autoDeploy: true`: кожен push у `main`, що змінює `apps/api/**`, `workers/intelligence/**` або `render.yaml`, автоматично перезбирає API, а зміни в `apps/web/**` перезбирають веб. Зміни лише в `.md` файлах деплой не запускають.

## Локальна збірка того самого образу

```bash
docker build -f apps/api/Dockerfile -t profit-pig-api .
docker run --rm -p 3000:3000 \
  -e DATABASE_URL=postgresql://profit:change-me@host.docker.internal:5432/profit_pig \
  -e JWT_SECRET=$(openssl rand -base64 32) profit-pig-api
```

Джерела: [Render Blueprint spec](https://render.com/docs/blueprint-spec), [Render free plan](https://render.com/docs/free).
