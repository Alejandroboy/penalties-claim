// apps/web/src/app/api/orders/route.ts
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { createPayment } from '@/lib/yookassa';
import { calculate, CalcInputError } from '@penalties-claim/engine';
import { PRICE_KOPECKS, type CreateOrderBody } from '@/lib/order';

/**
 * POST /api/orders
 * Тело: { calcInput, parties }
 * Поток: валидация через движок → заказ в базе → платёж в ЮKassa →
 * клиенту confirmation_url для редиректа на оплату.
 */
export async function POST(req: NextRequest) {
  let body: Partial<CreateOrderBody>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Некорректный JSON' }, { status: 400 });
  }
  if (!body.calcInput || !body.parties) {
    return NextResponse.json({ error: 'calcInput и parties обязательны' }, { status: 400 });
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
      amount: PRICE_KOPECKS,
    },
  });

  const payment = await createPayment({
    orderId: order.id,
    amountKopecks: PRICE_KOPECKS,
    description: `Претензия по неустойке, заказ ${order.id}`,
    returnUrl: `${process.env.APP_URL}/order/${order.id}`,
  });

  await prisma.order.update({
    where: { id: order.id },
    data: { yookassaPaymentId: payment.id },
  });

  return NextResponse.json({
    orderId: order.id,
    confirmationUrl: payment.confirmation?.confirmation_url,
  });
}
