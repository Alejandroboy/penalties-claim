// POST /api/yookassa/webhook
import { NextRequest, NextResponse } from 'next/server';
import { syncOrderWithPayment } from '@/lib/order-confirm';
import { getPayment } from '@/lib/yookassa';

/**
 * Модель доверия ЮKassa: уведомление НЕ подписано. Тело — только сигнал
 * «проверь платёж N». Истину читаем из их API, поэтому поддельный POST
 * на этот URL бесполезен.
 *
 * Идемпотентность: ЮKassa ретраит до ~24ч, пока не получит 200. Вся логика
 * перехода статусов живёт в syncOrderWithPayment и переживает повторы.
 */
export async function POST(req: NextRequest) {
  let paymentId: string | undefined;
  try {
    const body = await req.json();
    paymentId = body?.object?.id;
  } catch {
    return NextResponse.json({ ok: true });
  }
  if (!paymentId) return NextResponse.json({ ok: true });

  try {
    const payment = await getPayment(paymentId);
    const orderId = payment.metadata?.orderId;
    if (!orderId) return NextResponse.json({ ok: true }); // не наш платёж

    await syncOrderWithPayment(orderId, paymentId);
  } catch {
    // ЮKassa недоступна — пусть ретраят, у них это штатно
    return NextResponse.json({ error: 'verification failed' }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
