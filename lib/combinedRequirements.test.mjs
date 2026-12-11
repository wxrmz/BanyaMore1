import { after, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { scheduleText, visibleJournalCards, extensionOptions, journalVersion } from './yclientsJournal.ts';
import { changeJournal } from './yclientsJournalActions.ts';
import { bathDefinitions, kppAmountsOf, calculateDailyReport } from './yclientsReports.ts';
import { buildFinanceReport, resolveMapping } from './finance/engine.ts';
import { variableExpenseGroups, netIncomeRows } from './finance/detail.ts';
import { financeWorkbookFiles } from './finance/excel.ts';
import { dailyCashAfterExpenses, changeExpense } from './yclientsExpenses.ts';
import { createReceipt, deleteReceipt, missingReceiptItems } from './yclientsStock.ts';
import { visitPaymentView, changeVisitPayment } from './yclientsPayments.ts';
import { messageTemplates, saveMessageTemplate } from './adminMessageTemplates.ts';
import { listAdminOperations } from './adminOperationHistory.ts';
import { recordWorkAction } from './workEvents.ts';
import { vladivostokDate } from './vladivostokTime.ts';
import { invalidateYclientsReads } from './yclientsTransport.ts';
import { DEFAULT_BATHS } from './yclientsAvailability.ts';

const originalDirectory = process.cwd();
const temporary = await mkdtemp(join(tmpdir(), 'banyamore-acceptance-'));
process.chdir(temporary);
process.env.YCLIENTS_PARTNER_TOKEN = 'test-partner';
process.env.YCLIENTS_USER_TOKEN = 'test-integration';
const originalFetch = globalThis.fetch;

beforeEach(() => { invalidateYclientsReads(); globalThis.fetch = originalFetch; });
after(async () => { process.chdir(originalDirectory); globalThis.fetch = originalFetch; await rm(temporary, { recursive: true, force: true }); });

const today = vladivostokDate();
const date = '2026-12-11';
const staff = bathDefinitions[0].staffId;
const record = (id, datetime, hours = 2) => ({
  id, staff_id: staff, datetime, attendance: 0, seance_length: hours * 3600 + 1800, technical_break_duration: 1800,
  services: [], goods_transactions: [], finance_transactions: [],
});
const mockYclients = (handler) => {
  globalThis.fetch = async (input, init) => {
    const url = new URL(typeof input === 'string' ? input : input.url);
    assert.equal(url.hostname, 'api.yclients.com');
    const data = await handler(url.pathname.replace('/api/v1', ''), init?.method ?? 'GET',
      init?.body ? JSON.parse(init.body) : null, url.searchParams);
    if (data instanceof Response) return data;
    return Response.json({ success: true, data });
  };
};

test('night journal includes the next calendar day and marks rental and cleaning separately', () => {
  const night = record(1, `${date}T23:00:00+10:00`);
  const noShow = { ...record(2, '2026-12-12T05:00:00+10:00'), attendance: -1 };
  assert.equal(visibleJournalCards([night, noShow], '2026-12-12')[0].id, 1);
  assert.equal(new Date(visibleJournalCards([night], '2026-12-12')[0].cleanUntil).toISOString(), '2026-12-11T15:30:00.000Z');
  assert.match(scheduleText([night], date, 'busy'), /23:00 до 24:00/);
  const nextDay = scheduleText([night, noShow], '2026-12-12', 'busy');
  assert.match(nextDay, /00:00 до 01:00/);
  assert.doesNotMatch(nextDay, /01:30|05:00/);
  assert.match(scheduleText([night], '2026-12-12', 'free'), /01:30 до 24:00/);
});

test('extension options include the cleaning and next booking across midnight', () => {
  const night = record(1, `${date}T23:00:00+10:00`);
  assert.deepEqual(extensionOptions(night, [night]), [30, 60]);
  assert.deepEqual(extensionOptions(night, [night, record(2, '2026-12-12T02:00:00+10:00')]), [30]);
  assert.deepEqual(extensionOptions(night, [night, record(2, '2026-12-12T01:59:00+10:00')]), []);
});

test('booking sends the selected large-bath schedule and only the selected consent', async () => {
  const bath = DEFAULT_BATHS[2];
  let payload;
  mockYclients((path, method, body) => {
    if (method === 'POST') { payload = body; return [{ id: 41 }]; }
    if (path.startsWith('/record/')) return { ...record(41, payload.datetime), staff_id: bath.staffId };
    if (path.startsWith('/records/')) return [];
    assert.fail(path);
  });
  await changeJournal({ action: 'book', bath: bath.id, service: bath.bookingServices[0].serviceId, name: 'Тест',
    date, time: '23:00', phone: '79990000000', personalConsent: true, marketingConsent: false,
    requestId: '11111111-1111-4111-8111-111111111111' }, { login: 'test-owner', role: 'owner' });
  assert.equal(payload.staff_id, bath.staffId);
  assert.equal(payload.seance_length, 9000);
  assert.equal(payload.technical_break_duration, 1800);
  assert.deepEqual(payload.client_agreements, { is_personal_data_processing_allowed: true });
  assert.equal(payload.send_sms, false);
  assert.equal(payload.save_if_busy, false);
  assert.equal(payload.email_remain_hours, 0);
});

test('adding a paid extension updates rental and cleaning in the same confirmed request', async () => {
  let current = record(99, `${date}T23:00:00+10:00`);
  mockYclients((path, method, body) => {
    if (path.startsWith('/record/') && method === 'PUT') {
      current = { ...current, ...body, services: body.services.map((service) => ({ ...service, title: 'Продление 30 мин' })) };
      return current;
    }
    if (path.startsWith('/record/')) return current;
    if (path.startsWith('/records/')) return [current];
    if (path.startsWith('/services/')) return [{ id: 20897517, title: 'Продление 30 мин', price_min: 0, price_max: 0 }];
    if (path.startsWith('/user/permissions/')) return { record_form: { records_services_cost_access: true } };
    if (/\/(service_categories|goods|storages)\//.test(path)) return [];
    assert.fail(path);
  });
  await changeJournal({ action: 'addService', id: 99, version: journalVersion(current), service: 20897517, price: '600' }, { login: 'test-owner', role: 'owner' });
  assert.equal(current.seance_length, 10800);
  assert.equal(current.technical_break_duration, 1800);
  assert.equal(current.services[0].cost, 600);
});

test('KPP only recognizes the four active named programs and deduplicates a linked cashless check', () => {
  const nominal = kppAmountsOf([
    ...[200, 400, 600, 800].map((n) => ({ amount: n, program: { title: `АКЦИЯ ${n} КПП` }, status_id: 1 })),
    { amount: 200, program: { title: 'АКЦИЯ 200 КПП' }, status_id: 2 },
    { amount: 400, program: { title: 'Иная скидка 400' }, status_id: 1 },
    { amount: 1000, program: { title: 'АКЦИЯ 1000 КПП' }, status_id: 1 },
  ]);
  assert.deepEqual(nominal, [200, 400, 600, 800]);
  const tx = (id, amount, options = {}) => ({
    id, amount, date: `${date}T14:00:00+10:00`, account: { is_cash: false }, expense: { id: 257526, title: 'Чеки КПП' }, ...options,
  });
  const kpp = nominal.map((amount, i) => ({ amount, date: `${date}T14:00:00+10:00`,
    recordId: 501 + i, visitId: 700 + i, revenueRow: 'revenue.big_bath_2' }));
  const transactions = [
    tx(1, -200, { visit_id: 700 }), tx(2, -400, { record_id: 502, account: { is_cash: true } }), tx(3, -600),
  ];
  const report = buildFinanceReport({ from: date, to: date, transactions, records: new Map(), mapping: resolveMapping(), kpp });
  assert.equal(report.totals.revenue.total, 2000);
  assert.deepEqual(report.totals.fixed, { cash: 400, cashless: 2600, total: 3000 });
  assert.equal(report.operations.filter((op) => op.row === 'revenue.big_bath_2').length, 4);
  const day = calculateDailyReport({ date, transactions, kppChecks: kpp, kppCompensation: 2000 });
  assert.equal(day.expense, 3000);
  assert.equal(day.checks.length, 4);
});

test('net income preserves the November control totals before dividing and rounding', () => {
  const r = (key, total) => ({ key, total, title: key });
  const report = {
    blocks: [
      { id: 'revenue', rows: [r('revenue.small_bath', 547400), r('revenue.big_bath', 560100), r('revenue.big_bath_2', 564450)] },
      { id: 'fixed', rows: [r('fixed.gasoline', 10707), r('fixed.vladimir_salary', 159551.28)] },
    ],
    totals: { revenue: { total: 1950530 }, fixed: { total: 1449352.42 } },
  };
  const rows = netIncomeRows(report);
  assert.deepEqual(rows[0].values, [640260, 652960, 657310, 1950530]);
  assert.equal(rows.at(-2).values[3], -1449352.42);
  assert.deepEqual(rows.at(-1).values, [157142.53, 169842.53, 174192.53, 501177.58]);
});

test('variable expense workbook has signed numeric operations, typed dates and landscape print headings', () => {
  const transactions = [
    { id: 14, amount: -120, date: `${date}T14:30:00+10:00`, expense: { id: 1, title: 'Материалы' } },
    { id: 15, amount: 20, date: `${date}T15:10:00+10:00`, expense: { id: 1, title: 'Материалы' } },
    { id: 16, amount: -250, date: `${date}T15:10:00+10:00`, expense: { id: 364570, title: 'Зп Владимир Николаевич' } },
  ];
  const report = buildFinanceReport({ from: date, to: date, transactions, records: new Map(), mapping: resolveMapping(), warnings: ['Неполная сверка КПП'] });
  const expenses = variableExpenseGroups(report);
  assert.equal(expenses[0].total, -100);
  assert.deepEqual(expenses[0].operations.map((op) => op.amount), [-120, 20]);
  const workbook = new Map(financeWorkbookFiles(report));
  assert.match(workbook.get('xl/workbook.xml'), /Финотчёт.*Операции.*Переменные расходы.*Чистый доход/);
  assert.match(workbook.get('xl/worksheets/sheet1.xml'), /Неполная сверка КПП/);
  const standalone = new Map(financeWorkbookFiles(report, null, 'expenses'));
  assert.match(standalone.get('xl/workbook.xml'), /_xlnm.Print_Titles/);
  assert.match(standalone.get('xl/worksheets/sheet1.xml'), /orientation="landscape"/);
  assert.match(standalone.get('xl/worksheets/sheet1.xml'), /<c r="A4" s="\d+"><v>\d+\.\d+/);
});

test('cash balance includes income after the expense and excludes other days, accounts and transfers', () => {
  const tx = (id, at, amount, account = 1, day = date, expense = 253311) => ({
    id, date: `${day}T${at}+10:00`, amount, account: { id: account }, expense: { id: expense },
  });
  const detail = dailyCashAfterExpenses([
    tx(1, '10:00:00', -500), tx(2, '11:00:00', -200), tx(3, '18:00:00', 1000),
    tx(4, '09:00:00', 200, 2), tx(5, '19:00:00', 600, 1, '2026-12-10'), tx(6, '19:00:00', 1000, 1, date, 10),
  ]);
  assert.equal(detail.get(1), 500);
  assert.equal(detail.get(2), 300);
});

test('message templates persist and are isolated by the exact sign-in identity', async () => {
  const saved = await saveMessageTemplate('actual-user-A', { title: 'Окна', text: 'Свободно в 12:00' });
  await saveMessageTemplate('actual-user-A', { id: saved.id, title: 'Новое', text: 'Свободно в 13:00' });
  assert.equal((await messageTemplates('actual-user-A')).items[0].title, 'Новое');
  assert.equal((await messageTemplates('actual-user-a')).items.length, 0);
});

test('work history keeps one start and completion, with issues attributed even after completion', () => {
  const events = [];
  const now = 1797000000000;
  assert.ok(recordWorkAction(events, 'start', 'Анна', now));
  assert.equal(recordWorkAction(events, 'start', 'Иван', now + 1000), null);
  assert.ok(recordWorkAction(events, 'done', 'Иван', now + 2000));
  assert.ok(recordWorkAction(events, 'problem', 'Иван', now + 3000, 'Нужна проверка'));
  assert.equal(recordWorkAction(events, 'problem', 'Иван', now + 5000, 'Нужна проверка'), null);
  assert.deepEqual(events.map((event) => [event.action, event.by]), [['start', 'Анна'], ['done', 'Иван'], ['problem', 'Иван']]);
});

test('paid stock receipt resumes missing lines without a second document or debit', async () => {
  let created = 0;
  let replay = 0;
  let deletion = 0;
  let settlement = 0;
  let cash = -300;
  let rows = [{ id: 121, good_id: 1, amount: 2, cost_per_unit: 100, cost: 200 }];
  mockYclients((path, method, body) => {
    if (path.startsWith('/services/') || path.startsWith('/service_categories/')) return [];
    if (path.startsWith('/goods/')) return [{ good_id: 1, title: 'Товар 1' }, { good_id: 2, title: 'Товар 2' }];
    if (path.startsWith('/storages/')) return [{ id: 3, title: 'Склад' }];
    if (path.startsWith('/staff/')) return [{ id: staff, name: 'Малая баня' }];
    if (path.startsWith('/references/expenses/')) return [{ id: 1, title: 'Материалы' }];
    if (path.startsWith('/accounts/')) return [{ id: 4, title: 'Наличные' }];
    if (path.startsWith('/user/permissions/')) return { storages: { storages_create_transactions_buy_access: true } };
    if (path.startsWith('/storage_operations/operation/')) {
      assert.equal(method, 'POST');
      assert.equal(body.is_paid, true);
      assert.equal(body.account_id, 4);
      assert.equal(++created, 1);
      return { document: { id: 55, number: 2 } };
    }
    if (path.includes('/documents/goods_transactions/')) return rows;
    if (path.includes('/documents/finance_transactions/')) return [{ id: 88, amount: cash, account: { id: 4 } }];
    if (path.endsWith('/88')) {
      if (method === 'PUT') {
        if (++settlement === 1) return Response.json({ success: false }, { status: 409 });
        cash = body.amount;
      }
      return { id: 88, amount: cash, account: { id: 4 } };
    }
    if (path.endsWith('/122') && method === 'DELETE') {
      deletion += 1;
      rows = rows.filter((item) => item.id !== 122);
      return {};
    }
    if (path.endsWith('/55')) return { id: 55, type_id: 3, storage_id: 3 };
    if (path.startsWith('/storage_operations/goods_transactions/')) {
      assert.equal(body.document_id, 55);
      assert.equal(body.good_id, 2);
      if (++replay === 1) return Response.json({ success: false }, { status: 409 });
      rows = [...rows, { id: 122, good_id: 2, amount: 1, cost_per_unit: 100, cost: 100 }];
      return rows.at(-1);
    }
    assert.fail(path);
  });
  const requestId = '22222222-2222-4222-8222-222222222222';
  await assert.rejects(createReceipt({ action: 'createReceipt', requestId, date: today, time: '12:00', storage: 3,
    staff, paid: true, account: 4, items: [{ id: 1, quantity: 2, price: 100 }, { id: 2, quantity: 1, price: 100 }] }, 'test-owner'));
  await createReceipt({ requestId }, 'test-owner');
  await createReceipt({ requestId }, 'test-owner');
  assert.equal(created, 1);
  assert.equal(replay, 2);
  assert.equal((await listAdminOperations(0, 20)).entries.filter((entry) => entry.key === 'receipt:55:create').length, 1);
  assert.throws(() => missingReceiptItems([{ goodId: 1, quantity: 3, price: 100 }], rows), /Состав прихода изменился/);
  const remove = { action: 'deleteReceiptItem', requestId, transaction: 122 };
  await assert.rejects(deleteReceipt(remove, 'test-owner'));
  await deleteReceipt(remove, 'test-owner');
  assert.equal(deletion, 1);
  assert.equal(settlement, 2);
  assert.equal(cash, -200);
  assert.equal((await listAdminOperations(0, 20)).entries.filter((entry) => entry.key === 'receipt:55:122:delete').length, 1);
});

test('visit payments are bounded by the fresh YCLIENTS balance and by the allowed cash accounts', async () => {
  let last;
  mockYclients((path, method, body) => {
    if (path.startsWith('/record/')) return { ...record(61, `${date}T12:00:00+10:00`), documents: [{ id: 81, type_id: 7 }] };
    if (path.endsWith('/sale/81') && method === 'GET') return { state: { items: [{ cost_to_pay_total: 2600 }], payment_transactions: [], loyalty_transactions: [] },
      payment_methods: [{ slug: 'account', account_id: 4, account: { title: 'Наличные' }, is_applicable: true, applicable_amount: 2600 }] };
    if (path.endsWith('/sale/81/payment') && method === 'POST') { last = body; return { state: {} }; }
    assert.fail(path);
  });
  const view = await visitPaymentView(61, 'owner');
  const request = { action: 'pay', id: 61, version: view.version, method: 'account', methodId: 4 };
  await assert.rejects(changeVisitPayment({ ...request, amount: '2600.01' }, 'owner'), /больше остатка/);
  await assert.rejects(changeVisitPayment({ ...request, methodId: 88, amount: '1200.00' }, 'owner'), /недоступен/);
  assert.equal(last, undefined);
  await changeVisitPayment({ ...request, amount: '1200.00' }, 'owner');
  assert.deepEqual(last, { payment: { method: { slug: 'account', account_id: 4 }, amount: 1200 } });
});
