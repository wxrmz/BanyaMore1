import { bathDefinitions, fetchPages, YCLIENTS_COMPANY_ID } from './yclientsReports.ts';
import { shiftIsoDate } from './adminDateRange.ts';
import { vladivostokDate, VLADIVOSTOK_TIME_ZONE } from './vladivostokTime.ts';

/** The record fields the worker modules read (YCLIENTS /records). Money fields are never read. */
export type LiveRecord = {
  id?: number;
  staff_id?: number;
  datetime?: string;
  seance_length?: number;
  technical_break_duration?: number;
  deleted?: boolean;
  attendance?: number;
  comment?: string;
  kitchen_comment?: string;
  last_change_date?: string;
  create_date?: string;
  client?: { id?: number } | null;
  staff?: { name?: string } | null;
  services?: Array<{ id?: number; title?: string; amount?: number; is_kitchen?: boolean }>;
  goods_transactions?: Array<{ good_id?: number; title?: string; amount?: number; deleted?: boolean }>;
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY_START_HOUR = 6;

/** YCLIENTS sends "+10:00"; a bare local time is read as Vladivostok time, not server time. */
export const parseYclientsTime = (value: unknown): number | null => {
  if (typeof value !== 'string' || !value.trim()) return null;
  const text = value.trim().replace(' ', 'T');
  const ms = Date.parse(/[zZ]|[+-]\d{2}:?\d{2}$/.test(text) ? text : `${text}+10:00`);
  return Number.isFinite(ms) ? ms : null;
};

export const recordStartMs = (record: LiveRecord) => parseYclientsTime(record.datetime);

/** End of the guests' time: start + seance − technical break (the break is the cleaning slot). */
export const bookingEndMs = (record: LiveRecord) => {
  const start = recordStartMs(record);
  if (start === null) return null;
  const seance = Math.max(0, Number(record.seance_length) || 0);
  const pause = Math.min(seance, Math.max(0, Number(record.technical_break_duration) || 0));
  return start + (seance - pause) * 1000;
};

/**
 * Work day runs 06:00 → 06:00 next day (Vladivostok), so night bookings stay on "today".
 * fetchFrom/fetchTo are YCLIENTS dates; scopeStart is midnight of the work date.
 */
export const workWindow = (now: number) => {
  const workDate = vladivostokDate(new Date(now - DAY_START_HOUR * HOUR));
  const from = Date.parse(`${workDate}T0${DAY_START_HOUR}:00:00+10:00`);
  return {
    workDate,
    fetchFrom: workDate,
    fetchTo: shiftIsoDate(workDate, 1),
    from,
    to: from + 24 * HOUR,
    scopeStart: Date.parse(`${workDate}T00:00:00+10:00`),
  };
};
export type WorkWindow = ReturnType<typeof workWindow>;

const clockFormatter = new Intl.DateTimeFormat('ru-RU', {
  timeZone: VLADIVOSTOK_TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});
export const clock = (ms: number) => clockFormatter.format(new Date(ms));
export const localDate = (ms: number) => vladivostokDate(new Date(ms));

export type BathInfo = { id: string; title: string; staffId: number };

/** «Большая баня 1» → «Большая баня №1», as in the TZ card. */
export const workerBaths = (): BathInfo[] =>
  bathDefinitions.map((bath) => ({ id: bath.id, title: bath.title.replace(/ (\d+)$/, ' №$1'), staffId: bath.staffId }));

/** Fresh (non-cached) records through the shared YCLIENTS queue. Throws when YCLIENTS is unavailable. */
export async function fetchWorkerRecords(window: WorkWindow): Promise<LiveRecord[]> {
  return fetchPages<LiveRecord>((page, count) => {
    const query = new URLSearchParams({
      page: String(page),
      count: String(count),
      start_date: window.fetchFrom,
      end_date: window.fetchTo,
    });
    return `/records/${YCLIENTS_COMPANY_ID}?${query}`;
  }, 200, { force: true });
}
