# Деплой на Render

Інструкція, як розгорнути API PROFIT Pig на [Render](https://render.com) з файлу `render.yaml` (Render Blueprint).

## Що створюється

| Ресурс | Тип Render | План | Що робить |
|---|---|---|---|
| `profit-pig-db` | PostgreSQL 17 | free | База даних (регіон Frankfurt) |
| `profit-pig-api` | Web Service (Docker) | free | NestJS API + Python-воркер `profit_analytics` в одному контейнері |

Фронтенд (`apps/web`, Next.js) ще не написаний, тому в Blueprint його поки немає. Коли з'явиться, додамо другий сервіс.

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

`autoDeploy: true`: кожен push у `main`, що змінює `apps/api/**`, `workers/intelligence/**` або `render.yaml`, автоматично перезбирає API. Зміни лише в `.md` файлах деплой не запускають.

## Локальна збірка того самого образу

```bash
docker build -f apps/api/Dockerfile -t profit-pig-api .
docker run --rm -p 3000:3000 \
  -e DATABASE_URL=postgresql://profit:change-me@host.docker.internal:5432/profit_pig \
  -e JWT_SECRET=$(openssl rand -base64 32) profit-pig-api
```

Джерела: [Render Blueprint spec](https://render.com/docs/blueprint-spec), [Render free plan](https://render.com/docs/free).

## Email-запрошення

За замовчуванням `MAIL_TRANSPORT=log`: листи не надсилаються, а API повертає власнику посилання-запрошення (`acceptUrl`), яке можна переслати вручну.
Щоб надсилати справжні листи, в Render → `profit-pig-api` → **Environment** додай:

| Змінна | Значення |
|---|---|
| `MAIL_TRANSPORT` | `smtp`, `resend` або `ses` |
| `MAIL_FROM` | напр. `PROFIT Pig <no-reply@твій-домен>` (домен має бути підтверджений у провайдера) |
| `SMTP_URL` | для `smtp`: `smtp://user:password@host:587` |
| `RESEND_API_KEY` | для `resend` |
| `AWS_REGION`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY` | для `ses` |
| `APP_URL` | адреса вебзастосунку, на яку веде посилання в листі |
