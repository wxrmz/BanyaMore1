// Сверка финотчёта на живых данных YCLIENTS (только GET-запросы).
// Запуск: node --experimental-strip-types scripts/finance-reconcile.mjs 2026-09-01 2026-09-30 [out.json]
// Догрузка записей — как в lib/finance/data.ts. Токены читаются из .env.local и никуда не выводятся.
import fs from 'node:fs';
import { buildFinanceReport, resolveMapping } from '../lib/finance/engine.ts';
import { normalizeMappingStore } from '../lib/finance/mappingActions.ts';

const [from, to, out] = process.argv.slice(2);
if (!/^\d{4}-\d{2}-\d{2}$/.test(from ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(to ?? '')) {
  console.error('usage: finance-reconcile.mjs YYYY-MM-DD YYYY-MM-DD [out.json]');
  process.exit(1);
}
const env = Object.fromEntries(fs.readFileSync(new URL('../.env.local', import.meta.url), 'utf8').split('\n')
  .filter((line) => /^\w+=/.test(line))
  .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '')]));
const partner = env.YCLIENTS_PARTNER_TOKEN || env.YCLIENTS_API_KEY;
const company = env.YCLIENTS_COMPANY_ID || '1300176';
const auth = `Bearer ${partner}, User ${env.YCLIENTS_USER_TOKEN}`;

async function get(path) {
  for (let attempt = 0; attempt < 6; attempt += 1) {
    const response = await fetch(`https://api.yclients.com/api/v1${path}`, { headers: { Accept: 'application/vnd.yclients.v2+json', Authorization: auth } });
    if (response.status === 429) { await new Promise((resolve) => setTimeout(resolve, 3000)); continue; }
    const payload = await response.json();
    if (!response.ok || payload.success === false) throw new Error(`${path.split('?')[0]}: HTTP ${response.status}`);
    return payload.data;
  }
  throw new Error('rate limited');
}
async function pages(path, count) {
  const all = [];
  for (let page = 1; page <= 100; page += 1) {
    const batch = await get(`${path}&page=${page}&count=${count}`);
    all.push(...batch);
    if (batch.length < count) break;
  }
  return all;
}

const transactions = await pages(`/transactions/${company}?start_date=${from}&end_date=${to}&deleted=0`, 1000);
const records = await pages(`/records/${company}?start_date=${from}&end_date=${to}`, 200);
const byId = new Map(records.map((record) => [Number(record.id), record]));
for (const id of new Set(transactions.filter((tx) => (tx.sold_item_type === 'goods_transaction' || (!tx.sold_item_type && Number(tx.expense?.id) === 8)) && tx.record_id && !byId.has(tx.record_id)).map((tx) => tx.record_id))) {
  try { byId.set(id, await get(`/record/${company}/${id}`)); } catch { /* запись удалена — операция останется нераспределённой */ }
}
let store;
try { store = normalizeMappingStore(JSON.parse(fs.readFileSync(new URL('../data/finance-mapping.json', import.meta.url), 'utf8'))); } catch { store = undefined; }
const report = buildFinanceReport({ from, to, transactions, records: byId, mapping: resolveMapping(store) });
const { operations, ...summary } = report;
if (out) fs.writeFileSync(out, JSON.stringify({ ...summary, operationCount: operations.length, unmappedOperations: operations.filter((op) => !op.row) }, null, 1));
for (const block of [...report.blocks, report.unmapped]) {
  console.log(`\n${block.title}: нал ${block.totals.cash} | безнал ${block.totals.cashless} | всего ${block.totals.total}`);
  for (const row of block.rows) console.log(`  ${row.title}: ${row.cash} | ${row.cashless} | ${row.total} (${row.count})`);
}
console.log('\nИтоги:', JSON.stringify(report.totals));
console.log('Исключено:', JSON.stringify(report.excluded), 'операций в отчёте:', operations.length);
