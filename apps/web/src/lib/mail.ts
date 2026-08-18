import nodemailer from 'nodemailer';

/**
 * Отправка писем.
 * Без SMTP_HOST письмо печатается в консоль — локальная разработка не требует
 * почтового сервера, но видно, что именно ушло бы клиенту.
 */
function transport() {
  const host = process.env.SMTP_HOST;
  if (!host) return null;
  return nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT ?? 465),
    secure: process.env.SMTP_SECURE !== 'false',
    auth: { user: process.env.SMTP_USER!, pass: process.env.SMTP_PASSWORD! },
  });
}

export async function sendMail(params: { to: string; subject: string; text: string; html: string }) {
  const t = transport();
  if (!t) {
    console.info('[mail] SMTP не настроен, письмо не отправлено:\n', {
      to: params.to, subject: params.subject, text: params.text,
    });
    return;
  }
  await t.sendMail({
    from: process.env.MAIL_FROM ?? 'Неустойка.рф <no-reply@example.com>',
    ...params,
  });
}

/** Письмо с постоянной ссылкой на страницу заказа. */
export async function sendDocumentReadyEmail(params: { to: string; orderId: string }) {
  const url = `${process.env.APP_URL}/order/${params.orderId}`;
  await sendMail({
    to: params.to,
    subject: 'Ваша претензия готова',
    text:
      `Документ готов.\n\nСкачать: ${url}\n\n` +
      `Сохраните эту ссылку — по ней документ доступен в любой момент, ` +
      `в том числе если вы закрыли страницу.\n\nЗаказ ${params.orderId}`,
    html:
      `<p>Документ готов.</p>` +
      `<p><a href="${url}">Скачать претензию</a></p>` +
      `<p>Сохраните эту ссылку — по ней документ доступен в любой момент, ` +
      `в том числе если вы закрыли страницу.</p>` +
      `<p style="color:#666;font-size:13px">Заказ ${params.orderId}</p>`,
  });
}
