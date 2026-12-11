import type { Amounts, FinanceReport, FinanceReportBlock } from './engine.ts';

export type SheetSource = Pick<FinanceReport, 'from' | 'to' | 'blocks' | 'unmapped' | 'totals'>;
export type SheetRowKind = 'title' | 'block' | 'row' | 'total' | 'summary';
export type SheetRow = {
  key: string;
  kind: SheetRowKind;
  title: string;
  fill: string;
  large?: boolean;
  block?: FinanceReportBlock['id'];
  amounts?: Amounts;
  previous?: Amounts;
};

export const SHEET_HEAD_FILL = '#000000';
export const SHEET_COLUMNS = ['НАЛ', 'Б/Н', 'Всего'];
export const SHEET_FOOTER = 'ФОРМА ОПЛАТЫ';

const PALETTE: Record<FinanceReportBlock['id'], { head: string; rows: [string, string]; total: string }> = {
  revenue: { head: '#C6E0B4', rows: ['#C6E0B4', '#E2EFDA'], total: '#E2EFDA' },
  fixed: { head: '#FFE699', rows: ['#FFD966', '#FFE699'], total: '#FFF2CC' },
  variable: { head: '#F8CBAD', rows: ['#F4B183', '#F8CBAD'], total: '#FCE4D6' },
  credit: { head: '#D9D9D9', rows: ['#DDEBF7', '#FFFFFF'], total: '#FFFFFF' },
  unmapped: { head: '#D9D9D9', rows: ['#EDEDED', '#FFFFFF'], total: '#FFFFFF' },
};

const LABELS: ReadonlyArray<[string, string]> = [
  ['revenue.big_bath', 'ББ'],
  ['revenue.small_bath', 'МБ'],
  ['revenue.big_bath_2', 'ББ2'],
  ['revenue.parmaster', 'Пармастер'],
  ['revenue.extension', 'Продление'],
  ['revenue.extra_place', 'Доп. Место'],
  ['revenue.kitchen', 'Кухня'],
  ['revenue.drinks', 'Напитки'],
  ['revenue.beer', 'Пиво'],
  ['revenue.snacks', 'Снеки'],
  ['revenue.certificates', 'Сертификаты'],
  ['revenue.additional_service', 'Доп. усл.'],
  ['revenue.goods', 'Товары'],
  ['revenue.brooms', 'Веники'],
  ['fixed.electricity', 'Электроэнергия'],
  ['fixed.taxes', 'Налоги'],
  ['fixed.firewood', 'Дрова'],
  ['fixed.coal', 'Уголь'],
  ['fixed.security', 'Охрана'],
  ['fixed.beer', 'Пиво'],
  ['fixed.drinks', 'Напитки'],
  ['fixed.products', 'ЗАКУП продукты'],
  ['fixed.household', 'Закуп хоз. пренадлежностей'],
  ['fixed.admin_salary', 'Зарплата администратор'],
  ['fixed.stoker_salary', 'Зп истопник'],
  ['fixed.cook_salary', 'Зп повар'],
  ['fixed.cleaner_salary', 'Зп уборщица'],
  ['fixed.anatoly_salary', 'Зарплата Анатолий'],
  ['fixed.instagram_salary', 'Зарплата инстаграмм'],
  ['fixed.accountant_salary', 'Зарплата бухгалтер'],
  ['fixed.volodchenko_salary', 'Зп Володченко'],
  ['fixed.staff_food', 'Персонал питание'],
  ['fixed.water', 'Вода'],
  ['fixed.water_bottles', 'Вода балон'],
  ['fixed.linen', 'Белье'],
  ['fixed.pumping', 'Откачка'],
  ['fixed.taxi', 'Такси'],
  ['fixed.kpp_checks', 'Чеки за кпп'],
  ['fixed.advertising', 'Реклама'],
  ['fixed.gasoline', 'БЕНЗИН'],
  ['fixed.vladimir_salary', 'Зп Владимир Николаевич'],
  ['variable.statement', 'По выписке из лицевого счета пер.'],
  ['variable.construction', 'Строительные работы по Н.У.'],
  ['variable.materials', 'Закупка материалов'],
  ['variable.repair_works', 'Ремонтные работы'],
  ['variable.prepayment_refunds', 'Возврат предоплат'],
  ['variable.equipment_purchase', 'Закуп оборудования'],
  ['variable.equipment_repair', 'РЕМОНТ ОБОРУДОВАНИЯ'],
  ['variable.goods_purchase', 'Закупка товаров'],
  ['variable.brooms_purchase', 'Закупка веников'],
  ['variable.parmaster_salary', 'Зарплата пармастера'],
  ['variable.other', 'Прочие расходы'],
  ['variable.staff_products', 'Продукты купленные персоналом'],
  ['variable.parking', 'Парковка'],
  ['variable.lawyer', 'Адвокат'],
  ['credit.alfa_loan', 'Кредит АЛЬФА БАНК'],
  ['credit.alfa_card', 'Кредит. карта АЛЬФА БАНК'],
  ['credit.dv_card', 'Кредит. карта ДВ. БАНК'],
  ['credit.rshb_loan', 'Кредит РОССЕЛЬХОЗ БАНК'],
  ['credit.rshb_card', 'Кредит. карта РОССЕЛЬХОЗ БАНК'],
  ['credit.sber_briz_card', "Кредит. карта СБЕРБАНК ООО 'БРИЗ'"],
  ['credit.sber_card', 'Кредит. карта СБЕРБАНК'],
  ['credit.sber_briz_loan', "Кредит СБЕРБАНК ООО ''БРИЗ''"],
  ['credit.sber_loan', 'Кредит СБЕРБАНК'],
  ['credit.tbank_loan', 'Кредит Т-БАНК'],
  ['credit.tbank_anatoly_card', 'Кредит. карта Т-БАНК Анатолий'],
];
const LABEL = new Map(LABELS);
export const financeSheetLabel = (key: string, title: string) => LABEL.get(key) ?? title;
const ORDER = new Map(LABELS.map(([key], index) => [key, index]));

const negate = (value: Amounts): Amounts => ({ cash: -value.cash, cashless: -value.cashless, total: -value.total });
const isExpense = (id: FinanceReportBlock['id']) => id === 'fixed' || id === 'variable' || id === 'credit';

export const isWholeMonth = (from: string, to: string) => {
  const [year, month] = from.split('-').map(Number);
  return from.endsWith('-01') && to === `${from.slice(0, 8)}${new Date(Date.UTC(year, month, 0)).getUTCDate()}`;
};

const ruDate = (iso: string) => iso.split('-').reverse().join('.');

export function sheetTitle(from: string, to: string) {
  if (!isWholeMonth(from, to)) return `${ruDate(from)} — ${ruDate(to)}`;
  return new Intl.DateTimeFormat('ru-RU', { month: 'long', timeZone: 'UTC' }).format(new Date(`${from}T00:00:00Z`)).toLocaleUpperCase('ru-RU');
}

const blockList = (report: SheetSource) => [...report.blocks, ...(report.unmapped.rows.length ? [report.unmapped] : [])];

const sheetBlocks = (report: SheetSource) => blockList(report).map((block) => {
  const sign = isExpense(block.id) ? negate : (value: Amounts) => value;
  const rows = block.rows
    .map((row, index) => ({ row, index, order: ORDER.get(row.key) ?? Number.MAX_SAFE_INTEGER }))
    .sort((a, b) => a.order - b.order || a.index - b.index)
    .map(({ row }) => ({ key: row.key, title: LABEL.get(row.key) ?? row.title, amounts: sign(row) }));
  return { id: block.id, title: block.title, rows, totals: sign(block.totals) };
});

export function financeSheet(report: SheetSource, previous?: SheetSource | null) {
  const before = new Map<string, Amounts>();
  if (previous) {
    for (const block of sheetBlocks(previous)) {
      before.set(`block:${block.id}`, block.totals);
      block.rows.forEach((row) => before.set(`row:${block.id}:${row.key}`, row.amounts));
    }
    before.set('total:expenses', negate(previous.totals.expenses));
    before.set('total:balance', previous.totals.balance);
  }
  const rows: SheetRow[] = [];
  const push = (row: SheetRow) => rows.push(previous && row.amounts ? { ...row, previous: before.get(row.key) ?? { cash: 0, cashless: 0, total: 0 } } : row);
  for (const block of sheetBlocks(report)) {
    const palette = PALETTE[block.id];
    push({ key: `head:${block.id}`, kind: 'block', block: block.id, title: block.title.toLocaleUpperCase('ru-RU'), fill: palette.head, large: block.id === 'revenue' });
    block.rows.forEach((row, index) => push({ key: `row:${block.id}:${row.key}`, kind: 'row', block: block.id, title: row.title, fill: palette.rows[index % 2], amounts: row.amounts }));
    push({ key: `block:${block.id}`, kind: 'total', block: block.id, title: 'ИТОГО', fill: palette.total, amounts: block.totals });
  }
  push({ key: 'total:expenses', kind: 'summary', title: 'Общие расходы', fill: '#F4B183', amounts: negate(report.totals.expenses) });
  push({
    key: 'total:balance',
    kind: 'summary',
    title: isWholeMonth(report.from, report.to) ? 'Остаток на конец месяца' : 'Остаток за период',
    fill: '#FFD966',
    amounts: report.totals.balance,
  });
  return { title: sheetTitle(report.from, report.to), rows };
}
