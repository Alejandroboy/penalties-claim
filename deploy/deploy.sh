#!/usr/bin/env bash
# Выкладка новой версии. Запускать на сервере из корня репозитория:
#   ./deploy/deploy.sh
set -euo pipefail

cd "$(dirname "$0")/.."

echo "==> Забираем изменения"
git pull --ff-only

echo "==> Зависимости"
yarn install --frozen-lockfile

echo "==> Тесты (расчёт неустойки идёт в судебные документы — проверяем всегда)"
yarn workspace @penalties-claim/engine test
yarn workspace @penalties-claim/docgen test

echo "==> Миграции базы"
cd apps/web
npx prisma migrate deploy
npx prisma generate
cd ../..

echo "==> Сборка приложения"
# build:libs не нужен: пакеты отдают исходный TypeScript,
# Next компилирует их сам через transpilePackages
yarn workspace @penalties-claim/web build

echo "==> Перезапуск"
sudo systemctl restart penalties-web
sleep 3
sudo systemctl --no-pager status penalties-web | head -5

echo "==> Проверка"
curl -fsS -o /dev/null -w "главная: %{http_code}\n" http://127.0.0.1:3000/
echo "Готово."
