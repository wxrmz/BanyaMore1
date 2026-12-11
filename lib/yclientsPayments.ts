import { createHash } from 'node:crypto';
import { visitCashNames } from './yclientsExpenses.ts';
import { JournalError, timing, validDay } from './yclientsJournal.ts';
import { freshJournalRecord, idOf, moneyOf, str } from './yclientsJournalActions.ts';
import { kppAmountsOf, type RawRecord, yclientsRequest, YCLIENTS_COMPANY_ID as company } from './yclientsReports.ts';
import { localDate } from './workerRecords.ts';

type Entity = { id?: number; title?: string; number?: string };
type Method = {
  slug: string; is_applicable?: boolean; applicable_amount?: number; applicable_count?: number;
  account_id?: number; account?: Entity;
  loyalty_certificate_id?: number; loyalty_certificate?: Entity;
  loyalty_card_id?: number; loyalty_card?: Entity;
  loyalty_program_id?: number; loyalty_program?: Entity;
  loyalty_abonement_id?: number; loyalty_abonement?: Entity;
  deposit_id?: number; deposit?: Entity;
};
type Loyalty = { id?: number; status_id?: number; type_id?: number; amount?: number; is_discount?: boolean;
  loyalty_card_id?: number; loyalty_program_id?: number; title?: string; loyalty_program?: Entity; type?: Entity };
type Payment = { id?: number; amount?: number; account?: Entity; account_id?: number };
type Sale = {
  state?: { items?: Array<{ cost_to_pay_total?: number }>; loyalty_transactions?: Loyalty[]; payment_transactions?: Payment[] };
  payment_methods?: Method[];
};
type Certificate = { id: number; number: string; balance: number; status_id?: number; expiration_date?: string; type?: Entity; status?: Entity };

const amount = (value: unknown) => Math.round((Number(value) || 0) * 100);
const normalized = (title: unknown) => String(title ?? '').trim().toLowerCase();
const allowed = new Set(visitCashNames.map(normalized));
const paymentTitles: Record<string, string> = { account: 'Касса', loyalty_certificate: 'Сертификат', loyalty_card: 'Карта лояльности', loyalty_abonement: 'Абонемент', deposit: 'Личный счёт', loyalty_program: 'Акция' };

const methodEntity = (method: Method) => method.account ?? method.loyalty_certificate ?? method.loyalty_program ?? method.loyalty_card ?? method.loyalty_abonement ?? method.deposit;
const methodId = (method: Method) => method.account_id ?? method.loyalty_certificate_id ?? method.loyalty_program_id ?? method.loyalty_card_id ?? method.loyalty_abonement_id ?? method.deposit_id ?? methodEntity(method)?.id;
const nominal = (title?: string) => kppAmountsOf([{ program: { title } }])[0];
const active = (item: Loyalty) => Number(item.status_id ?? 1) === 1;
export const visitDocumentId = (record: RawRecord) => record.documents?.find((item) => Number(item.type_id) === 7)?.id;
const salePath = (id: number) => `/company/${company}/sale/${id}`;

async function readSale(documentId: number, force: boolean) {
  const sale = await yclientsRequest<Sale>(salePath(documentId), undefined, { force });
  const items = sale.state?.items;
  const payments = sale.state?.payment_transactions;
  const transactions = sale.state?.loyalty_transactions;
  if (!Array.isArray(items) || !Array.isArray(payments) || !Array.isArray(transactions) || !Array.isArray(sale.payment_methods)) {
    throw new JournalError('YCLIENTS не вернул полный счёт визита.', 502);
  }
  const loyalty = transactions.filter(active);
  const methods = sale.payment_methods;
  const cashAccounts = methods.filter((method) => method.slug === 'account' && method.is_applicable);
  const full = items.reduce((sum, item) => sum + amount(item.cost_to_pay_total), 0);
  const paid = payments.reduce((sum, item) => sum + amount(item.amount), 0);
  const left = cashAccounts.length ? Math.max(...cashAccounts.map((item) => amount(item.applicable_amount)))
    : Math.max(0, full - paid - loyalty.reduce((sum, item) => sum + Math.abs(amount(item.amount)), 0));
  return { full, paid, left, items, payments, loyalty, transactions, methods };
}

export async function journalInvoice(record: RawRecord) {
  const documentId = visitDocumentId(record);
  if (!documentId || !(record.paid_full || Number(record.payment_status) > 0 || record.finance_transactions?.length)) return null;
  const { full, paid, left } = await readSale(documentId, false);
  return { total: full / 100, paid: paid / 100, balance: left / 100 };
}

export async function checkoutState(recordId: number, role: string) {
  const record = await freshJournalRecord(recordId);
  const time = timing(record);
  if (!record.id || record.deleted || !time) throw new JournalError('Визит не найден.', 404);
  validDay(localDate(time.start), role);
  const documentId = visitDocumentId(record);
  if (!documentId) throw new JournalError('У этой записи ещё нет документа визита в YCLIENTS.', 409);
  const { full, paid, left, items, payments, loyalty, transactions, methods } = await readSale(documentId, true);
  const applied = loyalty.filter((item) => nominal(item.loyalty_program?.title ?? item.title));
  const version = createHash('sha256').update(JSON.stringify([record.last_change_date, left, full, payments, transactions, items])).digest('hex');
  return { record, documentId, methods, loyalty, left, version, full, paid, applied, payments };
}

async function certificates(phone: string, number = '') {
  const normalizedPhone = phone.replace(/\D/g, '');
  if (!/^\d{10,15}$/.test(normalizedPhone)) return [];
  const values = await yclientsRequest<Certificate[]>(`/loyalty/certificates/?${new URLSearchParams({ company_id: company, phone: normalizedPhone })}`, undefined, { force: true });
  return values.filter((item) => Number(item.balance) > 0 && (!number || item.number === number)
    && (!item.expiration_date || !Number.isFinite(Date.parse(item.expiration_date)) || new Date(item.expiration_date).getTime() > Date.now())
    && !/неактив|истек|просроч|погаш|отмен|заблок/i.test(item.status?.title ?? ''))
    .map((item) => ({ id: Number(item.id), number: String(item.number), balance: Number(item.balance), title: item.type?.title ?? 'Сертификат' }));
}

export async function visitPaymentView(id: number, role: string, query: { phone?: string; number?: string } = {}) {
  const state = await checkoutState(id, role);
  const methods = state.methods.filter((item) => {
    if (item.slug === 'account') return item.is_applicable && allowed.has(normalized(item.account?.title));
    if (item.slug === 'loyalty_program') return item.is_applicable && !state.applied.length && Boolean(nominal(item.loyalty_program?.title));
    return Boolean(paymentTitles[item.slug]);
  });
  const found = await certificates(query.phone || state.record.client?.phone || '', query.number).catch(() => []);
  return {
    version: state.version, total: state.full / 100, paid: state.paid / 100, balance: state.left / 100,
    methods: methods.flatMap((item) => {
      const id = methodId(item);
      if (!id) return [];
      return [{
        id: Number(id), slug: item.slug, title: methodEntity(item)?.title ?? paymentTitles[item.slug],
        cardId: item.loyalty_card_id ?? item.loyalty_card?.id, available: Number(item.applicable_amount) || 0, allowed: Boolean(item.is_applicable),
      }];
    }),
    closed: Number(state.record.attendance ?? state.record.visit_attendance) === -1,
    found,
    payments: state.payments.map((item) => ({ id: item.id, title: item.account?.title, amount: Number(item.amount) || 0 })),
    loyalty: state.loyalty.map((item) => ({ id: item.id, title: item.loyalty_program?.title ?? item.type?.title ?? 'Лояльность', amount: Number(item.amount) || 0 })),
    promos: state.applied.map((item) => ({ cardId: item.loyalty_card_id, id: item.loyalty_program_id, title: item.loyalty_program?.title ?? item.title ?? 'Акция КПП' })),
  };
}

export async function changeVisitPayment(body: Record<string, unknown>, role: string) {
  const id = idOf(body.id);
  const current = await checkoutState(id, role);
  if (current.version !== body.version) throw new JournalError('Счёт изменился. Обновите оплату перед повтором.', 409);
  if (Number(current.record.attendance ?? current.record.visit_attendance) === -1) throw new JournalError('Визит закрыт для оплаты.', 409);
  const method = str(body.method, 30);
  const methodKey = idOf(body.methodId);
  if (method === 'loyalty_program') {
    const card = idOf(body.cardId);
    const cancelling = body.action === 'cancelPromo';
    const valid = cancelling
      ? current.applied.some((item) => item.loyalty_card_id === card && item.loyalty_program_id === methodKey)
      : !current.applied.length && current.methods.some((item) => item.slug === method && item.is_applicable
        && Number(methodId(item)) === methodKey && Number(item.loyalty_card_id ?? item.loyalty_card?.id) === card && Boolean(nominal(item.loyalty_program?.title)));
    if (!valid) throw new JournalError('Акция КПП недоступна для этого визита.', 409);
    const verb = cancelling ? 'cancel' : 'apply';
    await yclientsRequest(`/visit/loyalty/${verb}_discount_program/${company}/${card}/${methodKey}`, {
      method: 'POST', body: JSON.stringify({ record_id: id, visit_id: idOf(current.record.visit_id) }),
    });
    return;
  }
  if (body.action !== 'pay') throw new JournalError('Неизвестное действие оплаты.');
  const sum = moneyOf(body.amount);
  if (amount(sum) > current.left) throw new JournalError('Сумма больше остатка к оплате.', 409);
  const choice = current.methods.find((item) => item.slug === method && item.is_applicable && Number(methodId(item)) === methodKey);
  let paymentMethod: Record<string, string | number>;
  const number = str(body.number, 80);
  if (method === 'account' && choice && allowed.has(normalized(choice.account?.title)) && amount(sum) <= amount(choice.applicable_amount)) {
    paymentMethod = { slug: 'account', account_id: methodKey };
  } else if (method === 'loyalty_certificate') {
    const phone = str(body.phone, 30) || current.record.client?.phone || '';
    const certificate = (await certificates(phone, number)).find((item) => item.id === methodKey);
    if ((!choice && !certificate) || amount(sum) > amount(choice ? choice.applicable_amount : certificate?.balance)) {
      throw new JournalError('Сертификат недоступен или его остаток меньше суммы оплаты.', 409);
    }
    paymentMethod = { slug: 'loyalty_certificate', loyalty_certificate_id: methodKey };
  } else if (method === 'deposit' && choice && amount(sum) <= amount(choice.applicable_amount)) {
    paymentMethod = { slug: 'deposit', deposit_id: methodKey };
  } else if (method === 'loyalty_card' && choice && amount(sum) <= amount(choice.applicable_amount)) {
    paymentMethod = { slug: 'loyalty_card', loyalty_card_id: methodKey };
  } else throw new JournalError('Способ оплаты недоступен для визита.', 409);

  const changed = await yclientsRequest<Sale>(`${salePath(current.documentId)}/payment`, {
    method: 'POST', body: JSON.stringify({ payment: { method: paymentMethod, amount: sum, ...(number && method === 'loyalty_certificate' ? { number } : {}) } }),
  });
  if (!changed?.state) throw new JournalError('Сверьте проведённые платежи перед повторной оплатой.', 409);
}
