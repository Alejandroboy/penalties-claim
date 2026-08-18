// apps/web/src/app/api/orders/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { buildPaymentUrl, isPaymentsConfigured } from '@/lib/robokassa';
import { calculate, CalcInputError } from '@penalties-claim/engine';
import { PRICE_KOPECKS, type CreateOrderBody } from '@/lib/order';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * POST /api/orders
 * Тело: { calcInput, parties, email }
 *
 * Робокасса не создаёт платёж по API: оплата — это редирект на их форму с
 * подписанными параметрами. Поэтому здесь мы только сохраняем заказ (он же
 * получает числовой invId) и отдаём клиенту готовую ссылку.
 */
export async function POST(req: NextRequest) {
  let body: Partial<CreateOrderBody>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Некорректный JSON' }, { status: 400 });
  }
  if (!body.calcInput || !body.parties || !body.email) {
    return NextResponse.json({ error: 'calcInput, parties и email обязательны' }, { status: 400 });
  }

  // Пока ключи Robokassa не получены, заказ не создаём: лучше честное
  // «оплата скоро», чем заказ, который невозможно оплатить.
  if (!isPaymentsConfigured()) {
    return NextResponse.json(
      { error: 'Оплата временно недоступна. Мы уже подключаем платежи.' },
      { status: 503 },
    );
  }

  const email = String(body.email).trim();
  if (!EMAIL_RE.test(email)) {
    return NextResponse.json({ error: 'Некорректный email' }, { status: 422 });
  }

  // Валидация входа — тем же движком, что посчитает документ.
  // Никакой второй схемы валидации: один источник истины.
  try {
    calculate(body.calcInput);
  } catch (e) {
    if (e instanceof CalcInputError) {
      return NextResponse.json({ error: 'Ошибки в расчёте', issues: e.issues }, { status: 422 });
    }
    throw e;
  }

  const order = await prisma.order.create({
    data: {
      docType: 'pretenziya',
      calcInput: body.calcInput as object,
      parties: body.parties as object,
      email,
      amount: PRICE_KOPECKS,
    },
  });

  const paymentUrl = buildPaymentUrl({
    invId: order.invId,
    amountKopecks: PRICE_KOPECKS,
    description: 'Формирование документа «Претензия об уплате неустойки»',
    email,
    orderId: order.id,
  });

  return NextResponse.json({ orderId: order.id, paymentUrl });
}
