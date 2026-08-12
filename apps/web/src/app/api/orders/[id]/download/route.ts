// GET /api/orders/:id/download?t=<signed-token>
import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { verifyDownloadToken } from '@/lib/download-token';
import { calculate, type CalcInput } from '@penalties-claim/engine';
import { buildPretenziya } from '@penalties-claim/docgen';
import type { OrderParties } from '@/lib/order';

/**
 * Двойная проверка: подпись токена (ссылку нельзя подобрать) + статус paid
 * в базе (старая ссылка перестаёт работать после возврата денег).
 * Файл не хранится — генерируется из сохранённого входа при каждом запросе.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const token = req.nextUrl.searchParams.get('t');
  if (!token) return NextResponse.json({ error: 'Нет токена' }, { status: 401 });

  const check = verifyDownloadToken(token, process.env.DOWNLOAD_SECRET!);
  if (!check.ok || check.orderId !== id) {
    return NextResponse.json({ error: 'Ссылка недействительна' }, { status: 403 });
  }

  const order = await prisma.order.findUnique({ where: { id } });
  if (!order) return NextResponse.json({ error: 'Заказ не найден' }, { status: 404 });
  if (order.status !== 'paid') {
    return NextResponse.json({ error: 'Заказ не оплачен' }, { status: 402 });
  }

  const calcInput = order.calcInput as unknown as CalcInput;
  const parties = order.parties as unknown as OrderParties;
  const calc = calculate(calcInput);

  const buf = await buildPretenziya({ ...parties, calcInput, calc });

  return new NextResponse(new Uint8Array(buf), {
    headers: {
      'Content-Type':
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
      'Content-Disposition': `attachment; filename="pretenziya-${id}.docx"`,
      'Cache-Control': 'no-store',
    },
  });
}
