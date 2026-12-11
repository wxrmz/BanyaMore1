'use client';

import { EXPENSE_COLUMNS, INCOME_COLUMNS, netIncomeRows, type variableExpenseGroups } from '@/lib/finance/detail';
import type { FinanceReport } from '@/lib/finance/engine';
import { formatMoney } from './FinanceShell';

const rubles = (value: number) => `${value > 0 ? '+' : ''}${formatMoney(value)} ₽`;

export function NetIncomeTable({ report }: { report: Pick<FinanceReport, 'blocks' | 'totals' | 'from' | 'to'> }) {
  return <table className="finance-detail min-w-[630px]">
    <caption>Чистый доход · {report.from} — {report.to}</caption>
    <thead><tr>{INCOME_COLUMNS.map((title) => <th key={title} scope="col">{title}</th>)}</tr></thead>
    <tbody>{netIncomeRows(report).map((row) => (
      <tr key={row.title} style={{ backgroundColor: row.fill }}>
        <th scope="row">{row.title}</th>
        {row.values.map((amount, index) => <td className="sheet-num" key={index}>{formatMoney(amount)} ₽</td>)}
      </tr>
    ))}</tbody>
  </table>;
}

export function VariableExpensesTable({ groups, total, from, to }: {
  groups: ReturnType<typeof variableExpenseGroups>; total: number; from: string; to: string;
}) {
  return <table className="finance-detail min-w-[1040px]">
    <caption>{from} — {to} (Владивосток)</caption>
    <thead><tr>{EXPENSE_COLUMNS.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
    {groups.map((group, index) => (
      <tbody key={group.title} style={{ backgroundColor: index % 2 ? '#e2efda' : '#fce4d6' }}>
        <tr style={{ backgroundColor: index % 2 ? '#c6e0b4' : '#f8cbad' }}><th scope="rowgroup" colSpan={10}>{group.title}</th></tr>
        {group.operations.map((operation, row) => (
          <tr key={`${operation.id}-${row}`}>
            {[operation.vladDateTime, operation.name, operation.articleTitle, operation.articleId, rubles(operation.amount),
              operation.payment === 'cash' ? 'Наличные' : 'Безналичные', operation.accountTitle, operation.comment, operation.source, operation.id]
              .map((value, column) => <td key={column} className={column === 4 ? 'sheet-num' : undefined}>{value || '—'}</td>)}
          </tr>
        ))}
        <tr><th colSpan={4} scope="row">Итого по статье</th><td className="sheet-num">{rubles(group.total)}</td><td colSpan={5} /></tr>
      </tbody>
    ))}
    <tfoot><tr><th colSpan={4} scope="row">Всего переменных расходов</th><td className="sheet-num">{rubles(total)}</td><td colSpan={5} /></tr></tfoot>
  </table>;
}
