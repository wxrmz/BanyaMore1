import { DEFAULT_BATHS } from './yclientsAvailability.ts';
import { bathDefinitions, currentKitchenServiceIds, getCatalog, type RawRecord, yclientsRequest, YclientsReportsError, YCLIENTS_COMPANY_ID as company } from './yclientsReports.ts';
import { CLEANING_SECONDS, extensionOptions, JournalError, journalCard, journalVersion, overlapsBooking, scheduleRecords, serviceKind, timing, validDay } from './yclientsJournal.ts';
import { localDate } from './workerRecords.ts';
import { getYclientsRights, hasYclientsRight } from './yclientsRights.ts';
import { setKitchenComment } from './kitchenComments.ts';
import { logAdminOperation } from './adminOperationHistory.ts';

export const str = (value: unknown, length: number) => typeof value === 'string' ? value.trim().slice(0, length) : '';
export const idOf = (value: unknown) => {
  const id = Number(value);
  if (!Number.isSafeInteger(id) || id < 1) throw new JournalError('Некорректный идентификатор.');
  return id;
};
export const moneyOf = (value: unknown) => {
  if (typeof value !== 'string' && typeof value !== 'number') throw new JournalError('Введите сумму.');
  const text = String(value).trim().replace(',', '.');
  const money = Number(text);
  if (!/^\d+(\.\d{1,2})?$/.test(text) || money <= 0 || money > 10_000_000) throw new JournalError('Введите положительную сумму с точностью до копеек.');
  return money;
};

export function localStart(date: string, time: string, role: string) {
  validDay(date, role);
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new JournalError('Введите время начала.');
  return `${date}T${time}:00+10:00`;
}

const recordPath = (id: number) => `/record/${company}/${id}`;
export const freshJournalRecord = (id: number) =>
  yclientsRequest<RawRecord>(`${recordPath(id)}?include_finance_transactions=1`, undefined, { force: true });
const noReminders = { send_sms: false, sms_before: false, sms_remain_hours: 0, email_remain_hours: 0 };
const noOverlap = (records: RawRecord[], staffId: number, start: number, seconds: number, except?: number) => {
  if (overlapsBooking(records, staffId, start, start + seconds * 1000, except)) {
    throw new JournalError('Запись пересекается с другой бронью или уборкой.', 409);
  }
};

const changedMessage = 'YCLIENTS не подтвердил итог операции. Обновите журнал и сверьте запись перед повтором.';
const updateRecord = (id: number, body: Record<string, unknown>) => yclientsRequest<RawRecord>(
  recordPath(id), { method: 'PUT', body: JSON.stringify(body) });

export async function changeJournal(body: Record<string, unknown>, identity: { role: string; login: string }) {
  const action = body.action;
  if (action === 'book') {
    const bath = DEFAULT_BATHS.find((item) => item.id === body.bath);
    const tariff = bath?.bookingServices.find((item) => item.serviceId === Number(body.service));
    if (!bath || !tariff) throw new JournalError('Выберите баню и тариф.');
    const date = str(body.date, 10);
    const datetime = localStart(date, str(body.time, 5), identity.role);
    const name = str(body.name, 80);
    const phone = str(body.phone, 40).replace(/[^+\d]/g, '');
    if (!name || !/^\+?\d{10,15}$/.test(phone)) throw new JournalError('Укажите имя и полный телефон.');
    const email = str(body.email, 150);
    if (email && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new JournalError('Некорректная электронная почта.');
    const apiId = str(body.requestId, 36);
    if (!/^[\da-f-]{36}$/i.test(apiId)) throw new JournalError('Обновите форму записи.');
    const records = await scheduleRecords(date, true);
    if (records.some((record) => record.api_id === apiId && Number(record.staff_id) === bath.staffId)) return;
    const length = tariff.durationMinutes * 60 + CLEANING_SECONDS;
    noOverlap(records, bath.staffId, Date.parse(datetime), length);
    const client = {
      name, phone, email, surname: str(body.surname, 80), patronymic: str(body.patronymic, 80),

    };
    const agreements = {
      ...(body.personalConsent === true ? { is_personal_data_processing_allowed: true } : {}),
      ...(body.marketingConsent === true ? { is_newsletter_allowed: true } : {}),
    };
    const response = await yclientsRequest<RawRecord[] | RawRecord>(`/records/${company}`, { method: 'POST', body: JSON.stringify({
      staff_id: bath.staffId, services: [{ id: tariff.serviceId }], client, datetime, seance_length: length,
      technical_break_duration: CLEANING_SECONDS, save_if_busy: false, comment: str(body.comment, 1000),
      api_id: apiId, ...(Object.keys(agreements).length ? { client_agreements: agreements } : {}), ...noReminders,
    }) });
    const result = Array.isArray(response) ? response[0] : response;
    if (!result?.id) throw new JournalError(changedMessage, 502);
    const saved = await freshJournalRecord(result.id);
    const times = timing(saved);
    if (!times || saved.staff_id !== bath.staffId || times.start !== Date.parse(datetime)
      || times.end - times.start !== tariff.durationMinutes * 60_000 || times.cleanUntil - times.end !== CLEANING_SECONDS * 1000) {
      throw new JournalError('Запись создана, но YCLIENTS вернул другое расписание или длительность. Проверьте журнал перед повтором.', 409);
    }
    return;
  }

  const recordId = idOf(body.id);
  const record = await freshJournalRecord(recordId);
  const bath = bathDefinitions.find((item) => item.staffId === Number(record.staff_id));
  const times = timing(record);
  if (!bath || !times || record.deleted) throw new JournalError('Запись бани не найдена.', 404);
  const originalDate = validDay(localDate(times.start), identity.role);
  if (journalVersion(record) !== body.version) throw new JournalError('Запись изменилась. Обновите журнал и повторите действие.', 409);
  if (action === 'status') {
    if (![-1, 0, 1, 2].includes(Number(body.status))) throw new JournalError('Недопустимый статус.');
    await updateRecord(recordId, { attendance: Number(body.status), ...noReminders });
    return;
  }
  if (action === 'move') {
    if (!hasYclientsRight(await getYclientsRights(), 'timetable', 'timetable_transferring_record_access')) {
      throw new JournalError('В YCLIENTS требуется право «Изменять сотрудника и время записи».', 403);
    }
    const date = str(body.date, 10);
    const datetime = localStart(date, str(body.time, 5), identity.role);
    const seconds = (times.cleanUntil - times.start) / 1000;
    noOverlap(await scheduleRecords(date, true), bath.staffId, Date.parse(datetime), seconds, recordId);
    await updateRecord(recordId, { staff_id: bath.staffId, datetime, save_if_busy: false,
      seance_length: seconds, technical_break_duration: (times.cleanUntil - times.end) / 1000, ...noReminders });
    return;
  }
  if (action === 'kitchenComment') {
    if (Number(record.attendance ?? record.visit_attendance) === -1) throw new JournalError('Визит закрыт для изменений.', 409);
    await setKitchenComment(recordId, str(body.kitchenComment, 300));
    return;
  }
  if (action !== 'addService' && action !== 'deleteService') throw new JournalError('Неизвестное действие.');
  if (Number(record.attendance ?? record.visit_attendance) === -1) {
    throw new JournalError('Для записи со статусом «Не пришёл» состав заблокирован.', 409);
  }
  const serviceId = idOf(body.service);
  const kitchenIds = await currentKitchenServiceIds().catch(() => new Set<number>());
  const kind = serviceKind(serviceId, kitchenIds.has(serviceId));
  if (kind === 'rental') throw new JournalError('Основную аренду нельзя изменить в составе визита.');
  const previous = (record.services ?? []).filter((item) => !item.deleted);
  const current = previous.find((item) => Number(item.id) === serviceId);
  const minutes = serviceId === 20897517 ? 30 : serviceId === 20898666 ? 60 : 0;
  let next = previous;
  let bookedEnd = times.end;
  if (action === 'deleteService') {
    if (!current) throw new JournalError('Позиция уже удалена. Обновите журнал.', 409);
    const card = journalCard(record, [])!;
    const item = card.services.find((item) => item.id === serviceId)!;
    if (record.finance_transactions === undefined || (record.paid_full && card.payments.length === 0)) {
      throw new JournalError('YCLIENTS не вернул оплаты визита. Сверьте баланс в YCLIENTS.', 409);
    }
    if (Math.round((card.total - item.total - card.paid) * 100) < 0) {
      throw new JournalError('Без этой позиции сумма станет меньше уже оплаченной. Сначала оформите возврат.', 409);
    }
    bookedEnd -= minutes * item.quantity * 60_000;
    if (bookedEnd <= times.start) throw new JournalError('Не удалось рассчитать длительность без продления.', 409);
    next = previous.filter((item) => Number(item.id) !== serviceId);
  } else {
    const catalog = await getCatalog();
    const service = catalog.services.find((item) => Number(item.id) === serviceId && item.active !== false && item.active !== 0);
    if (!service || (service.staff?.length && !service.staff.some((item) => Number(item.id) === bath.staffId))) {
      throw new JournalError('Услуга недоступна для выбранной бани.');
    }
    const quantity = minutes ? 1 : idOf(body.quantity);
    if (quantity > 100) throw new JournalError('Слишком большое количество.');
    const fixedPrice = Number(service.price_min) > 0 && Number(service.price_min) === Number(service.price_max) && !minutes;
    if (!fixedPrice && !hasYclientsRight(await getYclientsRights(), 'record_form', 'records_services_cost_access')) {
      throw new JournalError('В YCLIENTS требуется право на изменение стоимости услуг.', 403);
    }
    const price = fixedPrice ? Number(service.price_min) : moneyOf(body.price);
    if (minutes && !extensionOptions(record, await scheduleRecords(originalDate, true)).includes(minutes)) {
      throw new JournalError('Для продления и уборки недостаточно свободного времени.', 409);
    }
    bookedEnd += minutes * 60_000;
    if (current && Math.abs(Number(current.cost_per_unit ?? current.manual_cost ?? current.first_cost) - price) >= 0.01) {
      throw new JournalError('Для этой услуги уже сохранена другая цена. Сохраните существующую цену или разделите позиции в YCLIENTS.');
    }
    next = current
      ? previous.map((item) => item === current ? { ...item, amount: (Number(item.amount) || 1) + quantity } : item)
      : [...previous, { id: serviceId, amount: quantity, cost_per_unit: price, first_cost: price, manual_cost: price, cost: price * quantity, discount: 0 }];
  }
  const cleaning = minutes ? CLEANING_SECONDS : (times.cleanUntil - times.end) / 1000;
  const services = next.map((item) => ({
    id: item.id, amount: item.amount ?? 1,
    first_cost: item.first_cost ?? item.cost_per_unit ?? item.manual_cost,
    manual_cost: item.manual_cost ?? item.cost_per_unit,
    discount: item.discount,
    ...(item.cost !== undefined ? { cost: item.cost * (Number(item.amount ?? 1) / Number(previous.find((service) => service.id === item.id)?.amount ?? item.amount ?? 1)) } : {}),
  }));
  await updateRecord(recordId, { services, seance_length: (bookedEnd - times.start) / 1000 + cleaning,
    technical_break_duration: cleaning, save_if_busy: false, ...noReminders });
  const refreshed = await freshJournalRecord(recordId);
  const updated = (refreshed.services ?? []).filter((item) => !item.deleted).find((item) => Number(item.id) === serviceId);
  if ((action === 'deleteService' && updated) || (action === 'addService' && Number(updated?.amount ?? 0) !== Number(services.find((item) => item.id === serviceId)?.amount))
    || (minutes && timing(refreshed)?.end !== bookedEnd)) throw new JournalError(changedMessage, 409);
  if (action === 'addService' && kind === 'kitchen' && typeof body.kitchenComment === 'string') {
    await setKitchenComment(recordId, str(body.kitchenComment, 300));
  }
  if (action === 'deleteService' && current && (kind === 'kitchen' || kind === 'extension')) {
    await logAdminOperation({
      key: `visit:${recordId}:${serviceId}:${String(body.version)}`, action: kind === 'kitchen' ? 'Удалена позиция кухни' : 'Удалено продление',
      entityId: Number(record.visit_id) || recordId, actor: identity.login,
      fields: { Баня: bath.title, Позиция: current.title ?? String(serviceId), Количество: current.amount ?? 1, Сумма: Number(current.cost_to_pay ?? current.cost) || 0 },
    });
  }
}

export function journalError(error: unknown) {
  if (error instanceof JournalError) return { status: error.status, message: error.message };
  if (error instanceof YclientsReportsError) {
    if (error.status >= 400 && error.status < 500) return { status: error.status, message: error.message };
    return { status: 502, message: error.code === 'yclients_not_configured' ? error.message : changedMessage };
  }
  return { status: 500, message: 'Не удалось завершить операцию. Проверьте состояние перед повтором.' };
}
