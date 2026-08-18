# Развёртывание

Схема как в matrix-builder: приложение и nginx нативно, PostgreSQL в Docker.
Меньше слоёв, логи читаются напрямую, база обновляется и бэкапится предсказуемо.

## Первая установка на сервер

```bash
# 1. Пользователь и репозиторий
sudo adduser --disabled-password deploy
sudo su - deploy
git clone https://github.com/Alejandroboy/penalties-claim.git
cd penalties-claim

# 2. База
cp deploy/docker-compose.prod.yml .
POSTGRES_PASSWORD='...' docker compose -f docker-compose.prod.yml up -d

# 3. Переменные окружения
cp deploy/env.production.example apps/web/.env
chmod 600 apps/web/.env
$EDITOR apps/web/.env

# 4. Зависимости, миграции, сборка
yarn install --frozen-lockfile
cd apps/web && npx prisma migrate deploy && npx prisma generate && cd ../..
yarn workspace @penalties-claim/web build

# 5. systemd
sudo cp deploy/penalties-web.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now penalties-web

# 6. nginx + TLS
sudo cp deploy/nginx-penalties.conf /etc/nginx/sites-available/penalties
sudo ln -s /etc/nginx/sites-available/penalties /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
# Для домена .рф имя указывается в punycode:
sudo certbot --nginx -d xn--80ajmemhuih.xn--p1ai -d www.xn--80ajmemhuih.xn--p1ai

# 7. Бэкапы (ежедневно в 4:00)
sudo cp deploy/backup-db.sh /home/deploy/backup-db.sh
crontab -e   # 0 4 * * * /home/deploy/backup-db.sh >> /home/deploy/backups/log 2>&1
```

## Обновление

```bash
./deploy/deploy.sh
```

Скрипт делает всё по порядку: git pull, зависимости, тесты, миграции, сборка,
перезапуск, проверка. Тесты прогоняются намеренно: расчёт попадает в судебные
документы, и выкладывать его без зелёного прогона нельзя.

## После деплоя — настройки Robokassa

В личном кабинете магазина:

- ResultURL: `https://неустойка.рф/api/robokassa/result`, метод POST
- SuccessURL: `https://неустойка.рф/api/robokassa/success`, метод GET
- FailURL: `https://неустойка.рф/?payment=fail`

## Логи

```bash
journalctl -u penalties-web -f          # приложение
docker logs -f penalties-postgres       # база
tail -f /var/log/nginx/error.log        # nginx
```
