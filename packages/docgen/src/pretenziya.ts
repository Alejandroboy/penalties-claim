import {
  AlignmentType, BorderStyle, Document, HeadingLevel, Packer, Paragraph,
  ShadingType, Table, TableCell, TableRow, TextRun, WidthType,
} from 'docx';
import { PretenziyaOptions } from './types';
import { fmtRub } from '@penalties-claim/engine';

// ЕГО ЧАСТЬ: сумма прописью. Пока — маркер, который невозможно не заметить в документе.
import { numberToWordsRu } from './number-to-words';

const FONT = 'Times New Roman';
const SIZE = 24;               // 12pt в полупунктах
const SIZE_SMALL = 20;         // 10pt

const run = (text: string, opts: { bold?: boolean; size?: number } = {}) =>
  new TextRun({ text, font: FONT, size: opts.size ?? SIZE, bold: opts.bold });

const para = (text: string, opts: {
  bold?: boolean; align?: (typeof AlignmentType)[keyof typeof AlignmentType];
  spacingAfter?: number; indentFirstLine?: boolean;
} = {}) =>
  new Paragraph({
    alignment: opts.align ?? AlignmentType.JUSTIFIED,
    spacing: { after: opts.spacingAfter ?? 120, line: 300 },
    indent: opts.indentFirstLine === false ? undefined : { firstLine: 709 }, // 1.25 см
    children: [run(text, { bold: opts.bold })],
  });

export async function buildPretenziya(o: PretenziyaOptions): Promise<Buffer> {
  const totalClaim = o.debtAmount + o.calc.totalAfterCap;

  // ---- Шапка: адресат и отправитель (без красной строки, справа) ----
  const headerLines: Paragraph[] = [
    ...addressBlock('Кому:', o.debtor.name, [
      o.debtor.inn && `ИНН ${o.debtor.inn}`,
      o.debtor.ogrn && `ОГРН ${o.debtor.ogrn}`,
      o.debtor.address,
    ]),
    ...addressBlock('От:', o.creditor.name, [
      o.creditor.inn && `ИНН ${o.creditor.inn}`,
      o.creditor.ogrn && `ОГРН ${o.creditor.ogrn}`,
      o.creditor.address,
    ]),
  ];

  // ---- Таблица расчёта из сегментов движка ----
  const COLS = [2300, 900, 2200, 2300, 1660]; // DXA, сумма = 9360 (ширина текста A4)
  const th = (t: string, w: number) =>
    new TableCell({
      width: { size: w, type: WidthType.DXA },
      shading: { type: ShadingType.CLEAR, fill: 'EFEFEF' },
      children: [new Paragraph({
        alignment: AlignmentType.CENTER,
        children: [run(t, { bold: true, size: SIZE_SMALL })],
      })],
    });
  const td = (t: string, w: number, alignRight = false) =>
    new TableCell({
      width: { size: w, type: WidthType.DXA },
      children: [new Paragraph({
        alignment: alignRight ? AlignmentType.RIGHT : AlignmentType.CENTER,
        children: [run(t, { size: SIZE_SMALL })],
      })],
    });

  const calcTable = new Table({
    width: { size: 9360, type: WidthType.DXA },
    columnWidths: COLS,
    rows: [
      new TableRow({
        tableHeader: true,
        children: [
          th('Период', COLS[0]!), th('Дней', COLS[1]!), th('Долг', COLS[2]!),
          th('Ставка', COLS[3]!), th('Неустойка', COLS[4]!),
        ],
      }),
      ...o.calc.segments.map(s => new TableRow({
        children: [
          td(`${ru(s.from)} – ${ru(s.to)}`, COLS[0]!),
          td(String(s.days), COLS[1]!),
          td(fmtRub(s.debt), COLS[2]!, true),
          td(s.rateLabel, COLS[3]!),
          td(fmtRub(s.accrued), COLS[4]!, true),
        ],
      })),
      new TableRow({
        children: [
          new TableCell({
            columnSpan: 4,
            width: { size: COLS[0]! + COLS[1]! + COLS[2]! + COLS[3]!, type: WidthType.DXA },
            children: [new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [run(o.calc.capApplied ? 'Итого (с учётом ограничения):' : 'Итого:', { bold: true, size: SIZE_SMALL })],
            })],
          }),
          new TableCell({
            width: { size: COLS[4]!, type: WidthType.DXA },
            children: [new Paragraph({
              alignment: AlignmentType.RIGHT,
              children: [run(fmtRub(o.calc.totalAfterCap), { bold: true, size: SIZE_SMALL })],
            })],
          }),
        ],
      }),
    ],
  });

  const doc = new Document({
    styles: { default: { document: { run: { font: FONT, size: SIZE } } } },
    sections: [{
      properties: {
        page: { margin: { top: 1134, bottom: 1134, left: 1701, right: 850 } }, // ГОСТ-поля
      },
      children: [
        ...headerLines,
        new Paragraph({ spacing: { after: 240 }, children: [] }),

        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          alignment: AlignmentType.CENTER,
          spacing: { after: 60 },
          children: [run('ПРЕТЕНЗИЯ', { bold: true })],
        }),
        para('об уплате неустойки за нарушение обязательства по договору', {
          align: AlignmentType.CENTER, indentFirstLine: false, spacingAfter: 240,
        }),

        cityDateLine(o.city, o.date),

        // ---- Фабула ----
        para(
          `Между ${o.creditor.name} (далее — Кредитор) и ${o.debtor.name} (далее — Должник) ` +
          `заключён договор ${o.contract.subject} ${o.contract.number} от ${o.contract.date} (далее — Договор).`,
        ),
        para(
          `В соответствии с Договором Должник принял на себя обязательство ${o.contract.obligation}. ` +
          `Обязательство в установленный срок не исполнено. По состоянию на ${o.date} задолженность ` +
          `составляет ${fmtRub(o.debtAmount)}.`,
        ),
        para(
          `${o.contract.penaltyClause} за нарушение указанного обязательства предусмотрена неустойка. ` +
          `В соответствии со ст. 330 Гражданского кодекса РФ кредитор вправе требовать уплаты неустойки, ` +
          `определённой договором. ${o.calc.formulaNote}`,
        ),
        para(
          `Расчёт неустойки за период с ${ru(o.calcInput.periodStart)} по ${ru(o.calcInput.periodEnd)}:`,
          { spacingAfter: 120 },
        ),

        calcTable,

        new Paragraph({ spacing: { after: 120 }, children: [] }),
        para(
          `Размер неустойки составляет ${fmtRub(o.calc.totalAfterCap)} ` +
          `(${numberToWordsRu(o.calc.totalAfterCap)}).`,
          { bold: false },
        ),

        // ---- Требование ----
        para('На основании изложенного, руководствуясь ст. 309, 310, 330 ГК РФ,', { spacingAfter: 60 }),
        para('ТРЕБУЮ:', { bold: true, align: AlignmentType.CENTER, indentFirstLine: false }),
        para(
          `в течение ${o.responseDays} календарных дней с момента получения настоящей претензии ` +
          `уплатить Кредитору неустойку в размере ` +
          `${fmtRub(o.calc.totalAfterCap)}, а также погасить основной долг в размере ${fmtRub(o.debtAmount)} ` +
          `(итого: ${fmtRub(totalClaim)}) по следующим реквизитам:`,
        ),
        ...(o.creditor.bankDetails ?? 'Реквизиты не указаны').split('\n').map(line =>
          new Paragraph({
            indent: { left: 709 },
            spacing: { after: 0 },
            children: [run(line, { size: SIZE_SMALL })],
          }),
        ),
        new Paragraph({ spacing: { after: 120 }, children: [] }),
        para(
          'В случае неисполнения настоящей претензии в указанный срок Кредитор будет вынужден обратиться ' +
          'в суд с требованием о взыскании задолженности, неустойки, а также расходов по уплате ' +
          'государственной пошлины и судебных издержек.',
        ),

        // ---- Подпись ----
        new Paragraph({ spacing: { after: 480 }, children: [] }),
        new Paragraph({
          alignment: AlignmentType.LEFT,
          children: [run(`${o.creditor.signerName ?? o.creditor.name}    _______________`)],
        }),
      ],
    }],
  });

  return Buffer.from(await Packer.toBuffer(doc));
}

function addressBlock(label: string, name: string, lines: (string | undefined | false)[]): Paragraph[] {
  const mk = (t: string, bold = false) => new Paragraph({
    alignment: AlignmentType.RIGHT,
    indent: { left: 4500 },
    spacing: { after: 0 },
    children: [run(t, { bold, size: SIZE_SMALL })],
  });
  return [
    mk(`${label} ${name}`, true),
    ...lines.filter((x): x is string => Boolean(x)).map(l => mk(l)),
    new Paragraph({ spacing: { after: 120 }, children: [] }),
  ];
}

function cityDateLine(city: string, date: string): Paragraph {
  return new Paragraph({
    spacing: { after: 240 },
    tabStops: [{ type: 'right' as const, position: 9360 }],
    children: [
      run(`г. ${city}`),
      new TextRun({ text: `\t${date}`, font: FONT, size: SIZE }),
    ],
  });
}

/** ISO → русский формат дд.мм.гггг */
function ru(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}.${m}.${y}`;
}
