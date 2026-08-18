'use client';

import { useMemo, useState } from 'react';
import {
  calculate, fmtRub, advisePeriodStart, CalcInputError, KEY_RATES_RU,
  type CalcInput, type CalcResult, type DebtEvent, type RateSpec,
} from '@penalties-claim/engine';
import { PRICE_KOPECKS, type OrderParties } from '@/lib/order';
import {
  parseRubles, parseFraction, validateAmount, validateFraction, validateMultiplier,
  validateInn, validateDays, validateEmail, required, hasErrors, type FieldError,
} from '@/lib/validation';

type RateMode = 'perDay' | 'perYear' | 'key';
type KeyMode = 'fraction' | 'multiple';
type ApplyMode = 'byPeriods' | 'onDate';

const ruDate = (iso: string) => iso.split('-').reverse().join('.');

interface PaymentRow { id: number; date: string; amount: string }

/** Поле с подписью и местом под ошибку — единая разметка для всех полей. */
function Field({
                 label, error, children,
               }: { label: string; error?: FieldError; children: React.ReactNode }) {
  return (
    <div>
      {/* input внутри label: клик по подписи ставит фокус, и связь для
          скринридера не зависит от ручной раздачи id/htmlFor */}
      <label>
        <span className="label-text">{label}</span>
        {children}
      </label>
      {error && <div className="field-error">{error}</div>}
    </div>
  );
}

export default function Calculator() {
  const [debt, setDebt] = useState('500000');
  const [start, setStart] = useState('2025-06-01');
  const [end, setEnd] = useState('2025-12-01');
  const [mode, setMode] = useState<RateMode>('perDay');
  const [keyMode, setKeyMode] = useState<KeyMode>('fraction');
  const [applyMode, setApplyMode] = useState<ApplyMode>('byPeriods');
  const [rateDate, setRateDate] = useState('2025-12-01');
  const [percent, setPercent] = useState('0.1');
  const [fraction, setFraction] = useState('1/300');
  const [multiplier, setMultiplier] = useState('2');
  const [capOn, setCapOn] = useState(false);
  const [cap, setCap] = useState('10');
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [nextId, setNextId] = useState(1);
  const [showOrder, setShowOrder] = useState(false);

  const fieldErrors = {
    debt: validateAmount(debt, 'сумму долга'),
    fraction: mode === 'key' && keyMode === 'fraction' ? validateFraction(fraction) : null,
    multiplier: mode === 'key' && keyMode === 'multiple' ? validateMultiplier(multiplier) : null,
  };

  // Совет по ст. 193 ГК РФ: срок, попавший на нерабочий день, переносится,
  // и просрочка начинается позже. Подсказываем, но не исправляем сами.
  const advice = useMemo(() => advisePeriodStart(start), [start]);

  const calcInput = useMemo<CalcInput>(() => {
    const events: DebtEvent[] = [
      { date: start, amount: parseRubles(debt) ?? 0, type: 'initial' },
      ...payments
        .filter(p => p.date && (parseRubles(p.amount) ?? 0) > 0)
        .map<DebtEvent>(p => ({ date: p.date, amount: parseRubles(p.amount)!, type: 'payment' })),
    ];

    const application = applyMode === 'onDate'
      ? { mode: 'onDate' as const, date: rateDate }
      : { mode: 'byPeriods' as const };

    let rate: RateSpec;
    if (mode === 'perDay') rate = { kind: 'percentPerDay', percent: parseFloat(percent) || 0 };
    else if (mode === 'perYear') rate = { kind: 'percentPerYear', percent: parseFloat(percent) || 0 };
    else if (keyMode === 'fraction') {
      rate = { kind: 'keyRateFraction', fraction: parseFraction(fraction) ?? 300, application };
    } else {
      rate = {
        kind: 'keyRateMultiple',
        multiplier: parseFloat(multiplier.replace(',', '.')) || 1,
        application,
      };
    }

    return {
      events,
      periodStart: start,
      periodEnd: end,
      rate,
      ...(capOn ? { capPercentOfDebt: parseFloat(cap) || 0 } : {}),
      ...(mode === 'key' ? { keyRates: KEY_RATES_RU } : {}),
    };
  }, [debt, start, end, mode, keyMode, applyMode, rateDate, percent, fraction, multiplier, capOn, cap, payments]);

  // Движок — тот же пакет, что генерирует документ на сервере.
  // Считаем прямо в браузере: без сети, мгновенно, и цифры заведомо совпадут.
  const { result, errors } = useMemo(() => {
    try {
      return { result: calculate(calcInput), errors: null as string[] | null };
    } catch (e) {
      if (e instanceof CalcInputError) return { result: null, errors: e.issues };
      return { result: null, errors: ['Не удалось выполнить расчёт'] };
    }
  }, [calcInput]);

  return (
    <div className="stack">
      <div className="card stack">
        <div className="grid cols-3">
          <Field label="Сумма долга, ₽" error={fieldErrors.debt}>
            <input
              inputMode="decimal" value={debt} aria-invalid={!!fieldErrors.debt}
              className={fieldErrors.debt ? 'invalid' : ''}
              onChange={e => setDebt(e.target.value)}
            />
          </Field>
          <Field label="Первый день просрочки">
            <input type="date" value={start} onChange={e => setStart(e.target.value)} />
          </Field>
          <Field label="Последний день начисления">
            <input type="date" value={end} onChange={e => setEnd(e.target.value)} />
          </Field>
        </div>

        {advice && (
          <div className="notice">
            <strong>Проверьте первый день просрочки</strong>
            <p style={{ margin: '6px 0 10px' }}>{advice.reason}</p>
            <button type="button" className="ghost" onClick={() => setStart(advice.suggestedStart)}>
              Начать с {ruDate(advice.suggestedStart)}
            </button>
          </div>
        )}

        <div className="grid cols-2">
          <Field label="Как считается неустойка">
            <select value={mode} onChange={e => setMode(e.target.value as RateMode)}>
              <option value="perDay">Процент за день просрочки</option>
              <option value="perYear">Процент годовых</option>
              <option value="key">Зависит от ключевой ставки ЦБ</option>
            </select>
          </Field>

          {mode !== 'key' ? (
            <Field label={mode === 'perDay' ? 'Ставка, % в день' : 'Ставка, % годовых'}>
              <input inputMode="decimal" value={percent} onChange={e => setPercent(e.target.value)} />
            </Field>
          ) : (
            <div>
              <div className="label-text">Размер ставки</div>
              <div className="radio-row">
                <label className="radio">
                  <input
                    type="radio" name="keyMode" checked={keyMode === 'fraction'}
                    onChange={() => setKeyMode('fraction')}
                  />
                  Доля ставки
                </label>
                <label className="radio">
                  <input
                    type="radio" name="keyMode" checked={keyMode === 'multiple'}
                    onChange={() => setKeyMode('multiple')}
                  />
                  Кратность ставки
                </label>
              </div>
              {keyMode === 'fraction' ? (
                <>
                  <input
                    value={fraction} placeholder="1/300" aria-label="Доля ключевой ставки"
                    className={fieldErrors.fraction ? 'invalid' : ''}
                    onChange={e => setFraction(e.target.value)}
                  />
                  {fieldErrors.fraction && <div className="field-error">{fieldErrors.fraction}</div>}
                  <div className="hint">1/300 — налоги, ЖКХ, госконтракты. 1/150 — вторая просрочка по 44-ФЗ.</div>
                </>
              ) : (
                <>
                  <input
                    value={multiplier} placeholder="2" inputMode="decimal"
                    aria-label="Кратность ключевой ставки"
                    className={fieldErrors.multiplier ? 'invalid' : ''}
                    onChange={e => setMultiplier(e.target.value)}
                  />
                  {fieldErrors.multiplier && <div className="field-error">{fieldErrors.multiplier}</div>}
                  <div className="hint">Годовая ставка: {multiplier || '?'} × ключевая ставка ЦБ, делится на дни года.</div>
                </>
              )}
            </div>
          )}
        </div>

        {mode === 'key' && (
          <div className="grid cols-2">
            <Field label="Применить ставку">
              <select value={applyMode} onChange={e => setApplyMode(e.target.value as ApplyMode)}>
                <option value="byPeriods">По периодам действия</option>
                <option value="onDate">Одну ставку — на дату</option>
              </select>
            </Field>
            {applyMode === 'onDate' ? (
              <Field label="Ставка, действовавшая на дату">
                <input type="date" value={rateDate} onChange={e => setRateDate(e.target.value)} />
              </Field>
            ) : (
              <div className="hint" style={{ alignSelf: 'end', paddingBottom: 10 }}>
                Период разобьётся по датам решений ЦБ — так считают по умолчанию.
              </div>
            )}
          </div>
        )}

        <div>
          <label className="check">
            <input type="checkbox" checked={capOn} onChange={e => setCapOn(e.target.checked)} />
            Ограничить сумму неустойки
          </label>
          {capOn && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 8, maxWidth: 320 }}>
              <input
                inputMode="decimal" value={cap} aria-label="Процент от суммы долга"
                style={{ width: 100 }} onChange={e => setCap(e.target.value)}
              />
              <span className="muted">% от суммы долга</span>
            </div>
          )}
        </div>

        <div>
          <div className="label-text">Частичные оплаты</div>
          {payments.map((p, i) => (
            <div key={p.id} className="grid cols-3" style={{ marginBottom: 8 }}>
              <input
                type="date" value={p.date} aria-label={`Дата оплаты ${i + 1}`}
                onChange={e => setPayments(ps => ps.map(x => x.id === p.id ? { ...x, date: e.target.value } : x))}
              />
              <div>
                <input
                  inputMode="decimal" placeholder="Сумма, ₽" value={p.amount} aria-label={`Сумма оплаты ${i + 1}`}
                  className={p.amount && validateAmount(p.amount) ? 'invalid' : ''}
                  onChange={e => setPayments(ps => ps.map(x => x.id === p.id ? { ...x, amount: e.target.value } : x))}
                />
                {p.amount && validateAmount(p.amount) && (
                  <div className="field-error">{validateAmount(p.amount)}</div>
                )}
              </div>
              <button className="ghost" onClick={() => setPayments(ps => ps.filter(x => x.id !== p.id))}>
                Удалить
              </button>
            </div>
          ))}
          <button
            className="ghost"
            onClick={() => { setPayments(ps => [...ps, { id: nextId, date: '', amount: '' }]); setNextId(n => n + 1); }}
          >
            Добавить оплату
          </button>
        </div>
      </div>

      {errors && (
        <div className="card">
          <p className="error"><strong>Проверьте данные:</strong></p>
          <ul className="error">{errors.map(e => <li key={e}>{e}</li>)}</ul>
        </div>
      )}

      {result && <Result result={result} onOrder={() => setShowOrder(true)} />}

      {result && showOrder && <OrderForm calcInput={calcInput} calc={result} debtKop={parseRubles(debt) ?? 0} />}
    </div>
  );
}

function Result({ result, onOrder }: { result: CalcResult; onOrder: () => void }) {
  const days = result.segments.reduce((s, x) => s + x.days, 0);
  return (
    <div className="card stack">
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div>
          <div className="muted">Неустойка за {days} дн. просрочки</div>
          <div className="total-line">{fmtRub(result.totalAfterCap)}</div>
        </div>
        {result.capApplied && <span className="stamp">Ограничение применено</span>}
      </div>

      <table>
        <thead>
        <tr>
          <th>Период</th><th className="r">Дней</th><th className="r">Долг</th>
          <th>Ставка</th><th className="r">Неустойка</th>
        </tr>
        </thead>
        <tbody>
        {result.segments.map(s => (
          <tr key={s.from}>
            <td>{ruDate(s.from)} — {ruDate(s.to)}</td>
            <td className="r">{s.days}</td>
            <td className="r">{fmtRub(s.debt)}</td>
            <td>{s.rateLabel}</td>
            <td className="r">{fmtRub(s.accrued)}</td>
          </tr>
        ))}
        <tr className="total">
          <td colSpan={4} className="r">Итого</td>
          <td className="r">{fmtRub(result.totalAfterCap)}</td>
        </tr>
        </tbody>
      </table>

      {result.warnings.map(w => <p key={w} className="warn">{w}</p>)}

      <div>
        <button onClick={onOrder}>Сделать претензию с этим расчётом — {PRICE_KOPECKS / 100} ₽</button>
        <p className="muted" style={{ marginTop: 8 }}>
          Документ в Word: реквизиты сторон, ссылки на статьи ГК, таблица расчёта, требование и срок оплаты.
        </p>
      </div>
    </div>
  );
}

/**
 * ВАЖНО: компонент объявлен на уровне модуля, а НЕ внутри OrderForm.
 * Компонент, созданный внутри рендера, на каждый вызов имеет новый тип —
 * React размонтирует и монтирует input заново, и фокус слетает после
 * первого же символа. Нашли ровно так, на живой форме.
 */
function TextField({
                     label, value, error, placeholder, mode, type = 'text', onChange, onBlur,
                   }: {
  label: string;
  value: string;
  error: FieldError;
  placeholder?: string;
  mode?: 'numeric' | 'decimal';
  type?: 'text' | 'date';
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onBlur: () => void;
}) {
  return (
    <Field label={label} error={error}>
      <input
        type={type} value={value} placeholder={placeholder} inputMode={mode}
        aria-invalid={!!error} className={error ? 'invalid' : ''}
        onChange={onChange} onBlur={onBlur}
      />
    </Field>
  );
}

function OrderForm({ calcInput, calc, debtKop }: { calcInput: CalcInput; calc: CalcResult; debtKop: number }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Ошибки показываем только у полей, которых пользователь уже касался:
  // подсвечивать всю пустую форму на входе — грубо.
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [submitted, setSubmitted] = useState(false);
  const [form, setForm] = useState({
    creditorName: '', creditorInn: '', creditorAddress: '', creditorBank: '', signer: '',
    debtorName: '', debtorInn: '', debtorAddress: '',
    contractNumber: '', contractDate: '', contractSubject: 'поставки',
    obligation: '', penaltyClause: '', city: '', responseDays: '10',
    email: '',
  });

  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setForm(f => ({ ...f, [k]: e.target.value }));
  const blur = (k: keyof typeof form) => () => setTouched(t => ({ ...t, [k]: true }));

  /** Все правила формы в одном месте — их видно целиком и легко менять. */
  const errors: Record<string, FieldError> = {
    creditorName: required(form.creditorName, 'наименование кредитора'),
    creditorInn: validateInn(form.creditorInn),
    creditorAddress: required(form.creditorAddress, 'адрес кредитора'),
    creditorBank: required(form.creditorBank, 'реквизиты для оплаты'),
    debtorName: required(form.debtorName, 'наименование должника'),
    debtorInn: validateInn(form.debtorInn),
    debtorAddress: required(form.debtorAddress, 'адрес должника'),
    contractNumber: required(form.contractNumber, 'номер договора'),
    contractDate: required(form.contractDate, 'дату договора'),
    contractSubject: required(form.contractSubject, 'предмет договора'),
    obligation: required(form.obligation, 'нарушенное обязательство'),
    penaltyClause: required(form.penaltyClause, 'пункт договора о неустойке'),
    city: required(form.city, 'город'),
    responseDays: validateDays(form.responseDays),
    email: validateEmail(form.email),
  };
  const show = (k: string): FieldError =>
    (touched[k] || submitted) ? errors[k] ?? null : null;

  async function submit() {
    setSubmitted(true);
    if (hasErrors(errors)) {
      setError('Проверьте отмеченные поля — без них документ получится некорректным');
      return;
    }
    setBusy(true);
    setError(null);
    const parties: OrderParties = {
      creditor: {
        name: form.creditorName, inn: form.creditorInn, address: form.creditorAddress,
        bankDetails: form.creditorBank, signerName: form.signer,
      },
      debtor: { name: form.debtorName, inn: form.debtorInn, address: form.debtorAddress },
      contract: {
        number: form.contractNumber, date: form.contractDate, subject: form.contractSubject,
        obligation: form.obligation, penaltyClause: form.penaltyClause,
      },
      debtAmount: debtKop,
      responseDays: parseInt(form.responseDays, 10),
      city: form.city,
      date: new Date().toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }) + ' г.',
    };
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ calcInput, parties, email: form.email.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.issues?.join('; ') ?? data.error ?? 'Не удалось создать заказ');
      window.location.href = data.paymentUrl;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось создать заказ');
      setBusy(false);
    }
  }

  return (
    <div className="card stack">
      <h2>Данные для претензии</h2>
      <p className="muted">
        Сумма неустойки в документе: {fmtRub(calc.totalAfterCap)}. Эти поля попадут в текст —
        заполните так, как они должны выглядеть в документе.
      </p>

      <h3>Кредитор (вы)</h3>
      <div className="grid cols-2">
        <TextField
          label="Наименование" value={form.creditorName} error={show('creditorName')}
          placeholder="ООО «Ромашка»"
          onChange={set('creditorName')} onBlur={blur('creditorName')}
        />
        <TextField
          label="ИНН" value={form.creditorInn} error={show('creditorInn')}
          placeholder="7701234567" mode="numeric"
          onChange={set('creditorInn')} onBlur={blur('creditorInn')}
        />
        <TextField
          label="Адрес" value={form.creditorAddress} error={show('creditorAddress')}
          placeholder="101000, г. Москва, ул. Мясницкая, д. 1"
          onChange={set('creditorAddress')} onBlur={blur('creditorAddress')}
        />
        <TextField
          label="Подписант" value={form.signer} error={show('signer')}
          placeholder="Генеральный директор Петров П.П."
          onChange={set('signer')} onBlur={blur('signer')}
        />
      </div>
      <TextField
        label="Реквизиты для оплаты" value={form.creditorBank} error={show('creditorBank')}
        placeholder="р/с 40702…, банк, БИК"
        onChange={set('creditorBank')} onBlur={blur('creditorBank')}
      />

      <h3>Должник</h3>
      <div className="grid cols-3">
        <TextField
          label="Наименование" value={form.debtorName} error={show('debtorName')}
          placeholder="ООО «Одуванчик»"
          onChange={set('debtorName')} onBlur={blur('debtorName')}
        />
        <TextField
          label="ИНН" value={form.debtorInn} error={show('debtorInn')}
          placeholder="7809876543" mode="numeric"
          onChange={set('debtorInn')} onBlur={blur('debtorInn')}
        />
        <TextField
          label="Адрес" value={form.debtorAddress} error={show('debtorAddress')}
          placeholder="190000, г. Санкт-Петербург…"
          onChange={set('debtorAddress')} onBlur={blur('debtorAddress')}
        />
      </div>

      <h3>Договор</h3>
      <div className="grid cols-3">
        <TextField
          label="Номер" value={form.contractNumber} error={show('contractNumber')}
          placeholder="№ 42-П"
          onChange={set('contractNumber')} onBlur={blur('contractNumber')}
        />
        <TextField
          label="Дата" value={form.contractDate} error={show('contractDate')}
          type="date"
          onChange={set('contractDate')} onBlur={blur('contractDate')}
        />
        <TextField
          label="Предмет" value={form.contractSubject} error={show('contractSubject')}
          placeholder="поставки"
          onChange={set('contractSubject')} onBlur={blur('contractSubject')}
        />
      </div>
      <TextField
        label="Нарушенное обязательство" value={form.obligation} error={show('obligation')}
        placeholder="оплатить поставленный товар в срок до 31 мая 2025 г."
        onChange={set('obligation')} onBlur={blur('obligation')}
      />
      <div className="grid cols-3">
        <TextField
          label="Пункт о неустойке" value={form.penaltyClause} error={show('penaltyClause')}
          placeholder="Пунктом 6.2 Договора"
          onChange={set('penaltyClause')} onBlur={blur('penaltyClause')}
        />
        <TextField
          label="Город" value={form.city} error={show('city')}
          placeholder="Москва"
          onChange={set('city')} onBlur={blur('city')}
        />
        <TextField
          label="Срок на ответ, дней" value={form.responseDays} error={show('responseDays')}
          placeholder="10" mode="numeric"
          onChange={set('responseDays')} onBlur={blur('responseDays')}
        />
      </div>

      <h3>Куда прислать документ</h3>
      <div className="grid cols-2">
        <TextField
          label="Email" value={form.email} error={show('email')}
          placeholder="you@example.com"
          onChange={set('email')} onBlur={blur('email')}
        />
        <div className="hint" style={{ alignSelf: 'end', paddingBottom: 10 }}>
          На него придёт чек и постоянная ссылка на документ — пригодится,
          если случайно закроете страницу.
        </div>
      </div>

      {error && <p className="error">{error}</p>}
      <div>
        <button onClick={submit} disabled={busy}>
          {busy ? 'Готовим оплату…' : `Перейти к оплате — ${PRICE_KOPECKS / 100} ₽`}
        </button>
      </div>
    </div>
  );
}