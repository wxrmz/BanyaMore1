import { financeSheetLabel } from './sheet.ts';
import type { FinanceReport } from './engine.ts';

export const EXPENSE_COLUMNS = ['Дата и время', 'Операция', 'Статья YCLIENTS', 'ID статьи', 'Сумма', 'Оплата', 'Касса', 'Комментарий', 'Источник', 'ID операции'];
export const INCOME_COLUMNS = ['Статья (пост.) расходов', 'мб', 'бб', 'бб2', 'ИТОГО'];

export function variableExpenseGroups(report: Pick<FinanceReport, 'blocks' | 'operations'>) {
  const rows = report.blocks.find((block) => block.id === 'variable')?.rows ?? [];
  const groups = new Map(rows.map((row) => [row.key, { title: row.title, total: -row.total || 0, operations: [] as FinanceReport['operations'] }]));
  for (const operation of report.operations) {
    if (operation.row) groups.get(operation.row)?.operations.push(operation);
  }
  return [...groups.values()].filter((group) => group.operations.length);
}

const copyTo = (value: number) => Math.round(value * 100) / 100;
const split = (value: number) => [copyTo(value / 3), copyTo(value / 3), copyTo(value / 3), value];

export function netIncomeRows(report: Pick<FinanceReport, 'blocks' | 'totals'>) {
  const revenue = report.blocks.find((block) => block.id === 'revenue');
  const fixed = report.blocks.find((block) => block.id === 'fixed');
  const baths = ['revenue.small_bath', 'revenue.big_bath', 'revenue.big_bath_2']
    .map((key) => revenue?.rows.find((row) => row.key === key)?.total ?? 0);
  const other = report.totals.revenue.total - baths.reduce((sum, value) => sum + value, 0);
  const expenses = report.totals.fixed.total;
  const revenueValues = [...baths.map((amount) => copyTo(amount + other / 3)), report.totals.revenue.total];
  return [
    { title: 'ВЫРУЧКА ОЗДОРОВИТЕЛЬНОГО КОМПЛЕКСА', values: revenueValues, fill: '#c6e0b4' },
    ...(fixed?.rows ?? []).map((row, index) => ({
      title: financeSheetLabel(row.key, row.title), values: split(-row.total), fill: index % 2 ? '#ffd966' : '#ffe699',
    })),
    { title: 'ИТОГО РАСХОДОВ', values: split(-expenses), fill: '#f4b183' },
    { title: 'ИТОГО ДОХОД', values: [...baths.map((amount) => copyTo(amount + (other - expenses) / 3)), copyTo(report.totals.revenue.total - expenses)], fill: '#c6e0b4' },
  ];
}
