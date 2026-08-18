import { prisma } from './prisma';
import { sendDocumentReadyEmail } from './mail';

/**
 * Единственное место, где заказ переводится в «оплачен».
 *
 * Сюда ведут два подписанных пути: ResultURL (сервер-сервер, пароль #2) и
 * SuccessURL (возврат покупателя, пароль #1). Оба могут сработать почти
 * одновременно, поэтому переход сделан условным UPDATE: выигрывает первый,
 * второй меняет ноль строк — и письмо тоже уходит один раз.
 */
export async function markOrderPaid(orderId: string): Promise<void> {
  const { count } = await prisma.order.updateMany({
    where: { id: orderId, status: 'created' },
    data: { status: 'paid', paidAt: new Date() },
  });
  // Письмо шлёт только тот вызов, который реально перевёл заказ в «оплачен»
  if (count > 0) await sendDocumentEmailOnce(orderId);
}

/**
 * Отправка письма ровно один раз. Отметку ставим ДО отправки: лучше не
 * отправить письмо при сбое SMTP, чем прислать клиенту три одинаковых —
 * документ в любом случае доступен на странице заказа.
 */
export async function sendDocumentEmailOnce(orderId: string): Promise<void> {
  const { count } = await prisma.order.updateMany({
    where: { id: orderId, status: 'paid', emailSentAt: null },
    data: { emailSentAt: new Date() },
  });
  if (count === 0) return;

  const order = await prisma.order.findUnique({
    where: { id: orderId },
    select: { email: true },
  });
  if (!order?.email) return;

  try {
    await sendDocumentReadyEmail({ to: order.email, orderId });
  } catch (e) {
    // Сбрасываем отметку, чтобы следующая попытка могла отправить снова
    await prisma.order.updateMany({ where: { id: orderId }, data: { emailSentAt: null } });
    console.error('[mail] не удалось отправить письмо по заказу', orderId, e);
  }
}
