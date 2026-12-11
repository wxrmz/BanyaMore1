'use client';

import Link from 'next/link';
import { NetIncomeTable } from './FinanceDetailTables';
import { useCallback, useEffect, useMemo, useState } from 'react';
import FinancePrintSheet from '@/components/finance/FinancePrintSheet';
import FinanceOperationsDrawer, { type DrawerTarget } from '@/components/finance/FinanceOperationsDrawer';
import { buttonClass, FinancePeriodPicker, formatMoney, primaryButtonClass, useFinancePeriod } from '@/components/finance/FinanceShell';
import type { Amounts, FinanceReport as Report, FinanceReportBlock } from '@/lib/finance/engine';

type Summary = Pick<Report, 'from' | 'to' | 'blocks' | 'unmapped' | 'totals' | 'excluded' | 'possibleDuplicates' | 'warnings'>;
type Payload = { ok: boolean; message?: string; report?: Summary; previous?: Summary | null; fetchedAt?: string; lastSuccessAt?: string | null };

const AUTO_REFRESH_MS = 5 * 60_000;
// Непрозрачные фоны: первая колонка «липкая» и не должна просвечивать при прокрутке.
const BLOCK_STYLE: Record<string, { head: string; row: string; text: string }> = {
  revenue: { head: 'bg-[#1d3020]', row: 'bg-[#111a12]', text: 'text-[#9fd49a]' },
  fixed: { head: 'bg-[#3a2416]', row: 'bg-[#1c130d]', text: 'text-[#f0a07a]' },
  variable: { head: 'bg-[#3a3216]', row: 'bg-[#1b180c]', text: 'text-[#e8cf74]' },
  credit: { head: 'bg-[#16283c]', row: 'bg-[#0e1620]', text: 'text-[#8fb8e8]' },
  unmapped: { head: 'bg-[#3a1818]', row: 'bg-[#1d0f0f]', text: 'text-[#f08a8a]' },
  totals: { head: 'bg-[#3b2a15]', row: 'bg-[#1a140c]', text: 'text-[#d6a15f]' },
};
const TOTALS: Array<[keyof Report['totals'], string]> = [
  ['revenue', 'Выручка'],
  ['fixed', 'Постоянные расходы'],
  ['variable', 'Переменные расходы'],
  ['credit', 'Кредитные платежи'],
  ['expenses', 'Общие расходы'],
  ['beforeCredit', 'Результат до кредитных платежей'],
  ['unmapped', 'Нераспределённые операции (сальдо)'],
  ['balance', 'Остаток за период'],
];

const dateTime = (value?: string | null) => value
  ? new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Vladivostok', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value))
  : '—';

export default function FinanceReport() {
  const [period, setPeriod] = useFinancePeriod();
  const [data, setData] = useState<Payload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [compare, setCompare] = useState(false);
  const [drawer, setDrawer] = useState<DrawerTarget | null>(null);

  const load = useCallback(async (force = false) => {
    if (!period) return;
    setLoading(true);
    try {
      const query = new URLSearchParams({ ...period, compare: compare ? '1' : '0' });
      // POST — принудительная синхронизация (мутирующий запрос с проверкой origin).
      const response = await fetch(`/api/admin/finance/report?${query}`, { method: force ? 'POST' : 'GET', cache: 'no-store' });
      const payload = await response.json() as Payload;
      if (!response.ok || !payload.ok) throw new Error(payload.message || 'Не удалось загрузить отчёт.');
      setData(payload);
      setError('');
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Не удалось загрузить отчёт.');
    } finally {
      setLoading(false);
    }
  }, [period, compare]);

  useEffect(() => {
    void load();
    const timer = window.setInterval(() => void load(), AUTO_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);

  const report = data?.report && period && data.report.from === period.from && data.report.to === period.to ? data.report : null;
  const previous = compare ? data?.previous ?? null : null;
  const prevByKey = useMemo(() => {
    const map = new Map<string, Amounts>();
    if (!previous) return map;
    for (const block of [...previous.blocks, previous.unmapped]) {
      const unmapped = block.id === 'unmapped';
      map.set(unmapped ? 'unmapped' : `block:${block.id}`, block.totals);
      block.rows.forEach((row) => map.set(unmapped ? row.key : `row:${row.key}`, row));
    }
    Object.entries(previous.totals).forEach(([key, value]) => map.set(`total:${key}`, value));
    return map;
  }, [previous]);

  const closeDrawer = useCallback(() => setDrawer(null), []);
  if (!period) return null;

  const amountCell = (value: number, cell: string, payment: DrawerTarget['payment'], title: string, bold = false) => (
    <td className="px-3 py-2 text-right">
      <button
        type="button"
        onClick={() => setDrawer({ cell, payment, title })}
        className={`whitespace-nowrap rounded px-1 tabular-nums underline-offset-4 transition hover:bg-[#d6a15f]/15 hover:underline ${bold ? 'font-extrabold' : 'font-semibold'} ${value < 0 ? 'text-[#f08a8a]' : 'text-[#f4eee4]'}`}
      >
        {formatMoney(value)}
      </button>
    </td>
  );
  const deltaCells = (cellKey: string, value: Amounts, expense: boolean) => {
    if (!previous) return null;
    const before = prevByKey.get(cellKey)?.total ?? 0;
    const delta = value.total - before;
    // Рост расходов — плохо, рост выручки — хорошо.
    const good = expense ? delta < 0 : delta > 0;
    const displayedDelta = expense ? -delta : delta;
    return (
      <>
        <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-[#b9aea0]">{formatMoney(expense ? -before : before)}</td>
        <td className={`whitespace-nowrap px-3 py-2 text-right font-bold tabular-nums ${Math.abs(delta) < 0.005 ? 'text-[#81776d]' : good ? 'text-[#9fd49a]' : 'text-[#f0a07a]'}`}>
          {displayedDelta > 0 ? '+' : ''}{formatMoney(displayedDelta)}
        </td>
      </>
    );
  };
  const line = (title: string, value: Amounts, cellKey: string, style: { row: string }, options: { bold?: boolean; expense?: boolean; count?: number } = {}) => (
    <tr key={cellKey} className={`${style.row} border-t border-white/5`}>
      <th scope="row" className={`sticky left-0 z-10 ${style.row} max-w-[220px] px-3 py-2 text-left sm:max-w-none ${options.bold ? 'font-extrabold text-[#f4eee4]' : 'font-semibold text-[#e2d9cc]'}`}>
        {title}
        {options.count !== undefined && options.count > 0 && <span className="ml-2 text-xs font-semibold text-[#81776d]">{options.count}</span>}
      </th>
      {amountCell(options.expense ? -value.cash : value.cash, cellKey, 'cash', title, options.bold)}
      {amountCell(options.expense ? -value.cashless : value.cashless, cellKey, 'cashless', title, options.bold)}
      {amountCell(options.expense ? -value.total : value.total, cellKey, 'all', title, true)}
      {deltaCells(cellKey, value, options.expense ?? false)}
    </tr>
  );
  const columns = previous ? 6 : 4;
  const blockSection = (block: FinanceReportBlock) => {
    const style = BLOCK_STYLE[block.id];
    const expense = block.id !== 'revenue' && block.id !== 'unmapped';
    return (
      <tbody key={block.id}>
        <tr className={style.head}>
          <th colSpan={columns} scope="colgroup" className={`sticky left-0 ${style.head} px-3 py-2 text-left text-sm font-extrabold uppercase tracking-[0.1em] ${style.text}`}>
            {block.title}
            {block.id === 'unmapped' && <span className="ml-2 normal-case tracking-normal text-[#b9aea0]">доходы «+», расходы «−»; <Link className="underline" href={`/admin/finance/mapping?from=${period.from}&to=${period.to}`}>распределить</Link></span>}
          </th>
        </tr>
        {block.rows.map((row) => line(row.title, row, block.id === 'unmapped' ? row.key : `row:${row.key}`, style, { expense, count: row.count }))}
        {line('Итого', block.totals, block.id === 'unmapped' ? 'unmapped' : `block:${block.id}`, { row: style.head }, { bold: true, expense })}
      </tbody>
    );
  };

  return (
    <section>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
        <FinancePeriodPicker period={period} onChange={setPeriod} />
        <Link href={`/admin/finance/expenses?${new URLSearchParams(period)}`} className={buttonClass}>Переменные расходы</Link>
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-[#d6a15f]/25 px-3 text-sm font-bold text-[#b9aea0]">
            <input type="checkbox" checked={compare} onChange={(event) => setCompare(event.target.checked)} className="h-5 w-5 accent-[#d6a15f]" />
            Сравнить с прошлым периодом
          </label>
          <button type="button" onClick={() => void load(true)} disabled={loading} className={primaryButtonClass}>
            {loading ? 'Загрузка…' : 'Синхронизировать'}
          </button>
          <a href={`/api/admin/finance/export?${new URLSearchParams({ ...period, compare: compare ? '1' : '0' })}`} className={buttonClass}>Excel</a>
          <button type="button" onClick={() => window.print()} disabled={!report} className={buttonClass}>Печать</button>
        </div>
      </div>
      <p className="mb-4 text-sm font-semibold text-[#81776d]">
        Период {period.from} — {period.to} (Владивосток) · данные YCLIENTS от {dateTime(data?.fetchedAt)} · последняя успешная синхронизация {dateTime(data?.lastSuccessAt)} · автообновление каждые 5 минут
        {previous && ` · сравнение с ${previous.from} — ${previous.to}`}
      </p>
      {report?.warnings.map((warning) => <p role="status" className="mb-3 text-[#f0b45e]" key={warning}>{warning}</p>)}
      {error && <p className="mb-4 rounded-lg border border-[#f0b45e]/40 bg-[#2a1d0d] px-4 py-3 text-base font-semibold text-[#f0b45e]">{error}</p>}
      {!report && !error && <p className="text-lg font-semibold text-[#81776d]">Загрузка отчёта…</p>}
      {report && (
        <>
          <div className="overflow-x-auto rounded-lg border border-[#d6a15f]/25">
            <table className="w-full min-w-[640px] border-collapse text-[15px]">
              <thead>
                <tr className="bg-[#201912] text-xs font-extrabold uppercase tracking-[0.1em] text-[#d6a15f]">
                  <th scope="col" className="sticky left-0 z-20 bg-[#201912] px-3 py-3 text-left">Статья</th>
                  <th scope="col" className="px-3 py-3 text-right">Наличные</th>
                  <th scope="col" className="px-3 py-3 text-right">Безналичные</th>
                  <th scope="col" className="px-3 py-3 text-right">Всего</th>
                  {previous && <th scope="col" className="px-3 py-3 text-right">Всего (пред.)</th>}
                  {previous && <th scope="col" className="px-3 py-3 text-right">Разница</th>}
                </tr>
              </thead>
              {report.blocks.map(blockSection)}
              {report.unmapped.rows.length > 0 && blockSection(report.unmapped)}
              <tbody>
                <tr className={BLOCK_STYLE.totals.head}>
                  <th colSpan={columns} scope="colgroup" className={`sticky left-0 ${BLOCK_STYLE.totals.head} px-3 py-2 text-left text-sm font-extrabold uppercase tracking-[0.1em] ${BLOCK_STYLE.totals.text}`}>Итоговые показатели</th>
                </tr>
                {TOTALS.filter(([key]) => key !== 'unmapped' || report.unmapped.rows.length > 0).map(([key, title]) => line(
                  title,
                  report.totals[key],
                  `total:${key}`,
                  { row: key === 'balance' || key === 'beforeCredit' ? BLOCK_STYLE.totals.head : BLOCK_STYLE.totals.row },
                  { bold: key === 'balance' || key === 'beforeCredit' || key === 'expenses', expense: ['fixed', 'variable', 'credit', 'expenses'].includes(key) },
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3 text-sm font-semibold leading-6 text-[#81776d]">
            Общие расходы включают постоянные, переменные и кредитные платежи. Остаток = выручка + общие расходы{report.unmapped.rows.length > 0 ? ' + сальдо нераспределённых' : ''}.
            Нажмите на сумму, чтобы увидеть операции. Исключено: внутренние переводы — {report.excluded.transfers}, дубли — {report.excluded.duplicates}, вне периода — {report.excluded.outOfPeriod}.
          </p>
          {report.possibleDuplicates?.length > 0 && (
            <div className="mt-6 rounded-xl border border-[#f0b45e]/40 bg-[#2a1d0d] p-4">
              <h3 className="text-base font-extrabold text-[#f0b45e]">Возможные повторы — проверьте в YCLIENTS ({report.possibleDuplicates.length})</h3>
              <p className="mt-1 text-sm font-semibold text-[#b9aea0]">
                Одна сумма в один день проведена и через наличную кассу, и через банк. Возможно, покупку внесли дважды. В отчёте учтены обе операции: если это повтор, удалите лишнюю в YCLIENTS и нажмите «Синхронизировать».
              </p>
              <ul className="mt-3 grid gap-3">
                {report.possibleDuplicates.map((group) => (
                  <li key={`${group.date}:${group.amount}:${group.operations[0]?.id}`} className="rounded-lg bg-[#1a130b] px-3 py-2">
                    <p className="font-bold text-[#f4eee4]">{group.date.split('-').reverse().join('.')} · {formatMoney(group.amount)} ₽</p>
                    <ul className="mt-1 grid gap-0.5 text-sm text-[#d8cfc2]">
                      {group.operations.map((op) => (
                        <li key={op.id}>
                          {op.articleTitle} · {op.accountTitle}{op.comment ? ` · «${op.comment}»` : ''} · <span className="text-[#81776d]">операция #{op.id}</span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
      {report && <>
        <section className="mt-6">
          <div className="mb-3 flex flex-wrap gap-2">
            <button type="button" className={buttonClass} onClick={() => {
              document.body.dataset.financePrint = 'income';
              window.addEventListener('afterprint', () => { delete document.body.dataset.financePrint; }, { once: true });
              window.print();
            }}>Печать чистого дохода</button>
            <a className={buttonClass} href={`/api/admin/finance/export?${new URLSearchParams({ ...period, view: 'income' })}`}>Выгрузить чистый доход в Excel</a>
          </div>
          <div className="overflow-x-auto"><NetIncomeTable report={report} /></div>
        </section>
        <div className="finance-print finance-print-detail finance-print-income"><NetIncomeTable report={report} />{report.warnings.map((warning) => <p key={warning}>{warning}</p>)}</div>
        <FinancePrintSheet report={report} previous={previous} />
      </>}
      {drawer && <FinanceOperationsDrawer period={period} target={drawer} onClose={closeDrawer} />}
    </section>
  );
}
