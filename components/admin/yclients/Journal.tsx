'use client';

import VisitPayment from './VisitPayment';
import VisitGoods from './VisitGoods';
import { useState, type FormEvent } from 'react';
import { buttonClass, formatMoney, inputClass, primaryButtonClass } from '@/components/finance/FinanceShell';
import type { JournalCard } from '@/lib/yclientsJournal';
import { shiftIsoDate } from '@/lib/adminDateRange';
import { copyText, dateValue, intervalLabel, panel, statusLabels, timeValue, useWorkbench, vladDateTime, type BathChoice, type Mutation } from './shared';

type ClientResult = { id: number; label: string; name: string; surname: string; patronymic: string; phone: string; email: string };
type CatalogItem = { id: number; title: string; price: number; kind: string; staffIds?: number[] };
export type CustomerTarget = { id: number; phone: string };

export function JournalDate({ date, setDate, min, label }: { date: string; setDate: (date: string) => void; min?: string; label: string }) {
  return <div className="flex flex-wrap items-center gap-2">
    <button type="button" className={buttonClass} disabled={Boolean(min && date <= min)}
      onClick={() => setDate(shiftIsoDate(date, -1))} aria-label="Предыдущий день">←</button>
    <input className={inputClass} type="date" aria-label={label} value={date} min={min}
      onChange={(event) => { if (event.target.value) setDate(event.target.value); }} />
    <button type="button" className={buttonClass} onClick={() => setDate(shiftIsoDate(date, 1))} aria-label="Следующий день">→</button>
  </div>;
}

function BookingForm({ baths, date, min, mutate, onClose }: { baths: BathChoice[]; date: string; min?: string; mutate: Mutation; onClose: () => void }) {
  const [bath, setBath] = useState(baths[0]);
  const [requestId] = useState(() => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (value) => value.toString(16).padStart(2, '0')).join('').padEnd(36, '0'));
  const [query, setQuery] = useState('');
  const [fields, setFields] = useState({ name: '', surname: '', patronymic: '', phone: '', email: '' });
  const [pending, setPending] = useState(false);
  const [selected, setSelected] = useState(false);
  const search = useWorkbench<ClientResult[]>(!selected && query.trim().length >= 2 ? { view: 'customers', q: query } : null, 0, 300);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (pending) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    try {
      await mutate({ ...values, bath: bath.id, action: 'book', requestId, personalConsent: values.personalConsent === 'on', marketingConsent: values.marketingConsent === 'on' });
      onClose();
    } catch { /* Error is shown next to the journal toolbar. */ } finally { setPending(false); }
  };
  return <form className={`${panel} grid gap-3`} onSubmit={submit}>
    <h3 className="font-bold">Новая запись</h3>
    <label className="grid gap-1">Найти клиента по ФИО или телефону
      <input className={inputClass} value={query} onChange={(e) => { setSelected(false); setQuery(e.target.value); }} />
    </label>
    {'error' in search && search.error && <p role="status">{search.error}</p>}
    {'data' in search && search.data?.length ? <ul className="space-y-1">{search.data.map((item) => (
      <li key={item.id}><button type="button" className={buttonClass} onClick={() => {
        setFields({ name: item.name, surname: item.surname, patronymic: item.patronymic, phone: item.phone, email: item.email });
        setQuery(item.label);
        setSelected(true);
      }}>{item.label} · {item.phone}</button></li>
    ))}</ul> : null}
    <div className="grid min-w-0 gap-2 sm:grid-cols-2">
      <label className="grid gap-1">Баня<select value={bath.id} className={inputClass} onChange={(e) => setBath(baths.find((item) => item.id === e.target.value)!)}>{baths.map((item) => <option value={item.id} key={item.id}>{item.title}</option>)}</select></label>
      <label className="grid gap-1">Тариф<select name="service" key={bath.id} className={inputClass}>{bath.tariffs.map((item) => <option value={item.serviceId} key={item.serviceId}>{item.label}</option>)}</select></label>
      <label className="grid gap-1">Дата<input type="date" name="date" min={min} defaultValue={date} required className={inputClass} /></label>
      <label className="grid gap-1">Начало<input type="time" name="time" required className={inputClass} /></label>
      {([['surname', 'Фамилия'], ['name', 'Имя'], ['patronymic', 'Отчество'], ['phone', 'Телефон'], ['email', 'Электронная почта']] as const).map(([key, title]) => (
        <label className="grid gap-1" key={key}>{title}<input type={key === 'email' ? 'email' : key === 'phone' ? 'tel' : 'text'} className={inputClass}
          name={key} value={fields[key]} required={key === 'name' || key === 'phone'} onChange={(e) => setFields({ ...fields, [key]: e.target.value })} /></label>
      ))}
    </div>
    <label className="grid gap-1">Комментарий<textarea name="comment" className="rounded bg-[#0f0c09] p-2 text-base" maxLength={1000} /></label>
    <label className="flex items-start gap-2"><input className="mt-1" type="checkbox" name="personalConsent" />Клиент дал согласие на обработку персональных данных</label>
    <label className="flex items-start gap-2"><input className="mt-1" type="checkbox" name="marketingConsent" />Клиент дал согласие на отправку информационно-рекламной рассылки</label>
    <div className="flex flex-wrap gap-2"><button className={primaryButtonClass} disabled={pending}>{pending ? 'Сохраняем…' : 'Сохранить бронь'}</button>
      <button className={buttonClass} type="button" onClick={onClose} disabled={pending}>Закрыть</button></div>
  </form>;
}

function RecordCard({ record, mutate, openClient, min, bath }: { record: JournalCard; mutate: Mutation; openClient: (client: CustomerTarget) => void; min?: string; bath?: BathChoice }) {
  const [section, setSection] = useState('');
  const [pending, setPending] = useState(false);
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<CatalogItem | null>(null);
  const [copied, setCopied] = useState(false);
  const catalog = useWorkbench<CatalogItem[]>(['service', 'kitchen', 'extension'].includes(section) ? { view: 'catalog' } : null);
  const canEdit = record.status !== -1;
  const status = statusLabels[record.status] ?? statusLabels[0];
  const save = async (input: Record<string, unknown>) => {
    if (pending) return;
    setPending(true);
    try {
      await mutate({ ...input, id: record.id, version: record.version });
      setSection('');
      setSelected(null);
    } catch { /* Error is shown next to the journal toolbar. */ } finally { setPending(false); }
  };
  const switchSection = (value: string) => { setSection(section === value ? '' : value); setQuery(''); setSelected(null); };
  const shown = 'data' in catalog ? catalog.data?.filter((item) => item.kind === section
    && (!item.staffIds?.length || (bath && item.staffIds.includes(bath.staffId)))
    && (section !== 'extension' || record.extensions.includes(item.id === 20897517 ? 30 : 60))
    && item.title?.toLocaleLowerCase('ru').includes(query.trim().toLocaleLowerCase('ru'))).slice(0, 35) : [];
  return <article className={panel}>
    <header className="flex flex-wrap items-center justify-between gap-2">
      <div><h3 className="text-lg font-bold">{record.bath} · {intervalLabel(record.start, record.end)}</h3>
        {record.cleanUntil > record.end && <p className="text-sm text-[#b9aea0]">Уборка {dateValue(record.end) !== dateValue(record.start) ? `${vladDateTime(record.end)} — ${timeValue(record.cleanUntil)}` : intervalLabel(record.end, record.cleanUntil)}</p>}</div>
      <span className="flex items-center gap-2"><i className="h-2 w-2 rounded-full" style={{ background: status.color }} />{status.title}</span>
    </header>
    <p className="mt-2 text-sm">{record.extensions.length ? `Доступно продление · ${record.extensions.map((minutes) => minutes === 30 ? '30 мин' : '1 ч').join(' · ')}` : 'Продление недоступно'}</p>
    <p className="mt-2">{record.client.name || 'Клиент не указан'}{record.client.phone ? ` · ${record.client.phone}` : ''}</p>
    {(record.client.id > 0 || record.client.phone) && <div className="mt-2 flex flex-wrap gap-2">
      {record.client.phone && <button className={buttonClass} onClick={() => void copyText(record.client.phone).then(setCopied)}>{copied ? 'Номер скопирован' : 'Копировать номер'}</button>}
      <button className={buttonClass} onClick={() => openClient(record.client)}>Карточка клиента</button>
    </div>}
    {record.comment && <p className="mt-2 whitespace-pre-wrap break-words">К записи · {record.comment}</p>}
    {record.clientComment && <p className="whitespace-pre-wrap break-words">Клиент · {record.clientComment}</p>}
    <p className="mt-2 font-bold">Всего {formatMoney(record.total)} ₽ · осталось {formatMoney(record.balance)} ₽</p>
    <div className="my-3 flex flex-wrap gap-2">
      <label className="sr-only" htmlFor={`status-${record.id}`}>Статус записи</label>
      <select id={`status-${record.id}`} className={inputClass} value={record.status} disabled={pending}
        onChange={(e) => void save({ action: 'status', status: Number(e.target.value) })}>
        {[0, 2, 1, -1].map((value) => <option value={value} key={value}>{statusLabels[value].title}</option>)}
      </select>
      <button className={buttonClass} onClick={() => switchSection('move')} disabled={pending}>Перенести</button>
      <button className={buttonClass} onClick={() => switchSection('items')}>Состав визита</button>
      {[['service', 'Добавить услугу'], ['kitchen', 'Добавить кухню'], ['extension', 'Добавить продление'], ['goods', 'Добавить товары'], ['payments', 'Оплата'], ['kitchenComment', 'Комментарий повару']].map(([id, title]) =>
        <button key={id} className={buttonClass} disabled={!canEdit || pending || (id === 'extension' && !record.extensions.length)} onClick={() => switchSection(id)}>{title}</button>)}
    </div>
    {section === 'move' && <form className="flex flex-wrap gap-2" onSubmit={(e) => {
      e.preventDefault();
      void save({ action: 'move', ...Object.fromEntries(new FormData(e.currentTarget)) });
    }}>
      <input className={inputClass} type="date" name="date" aria-label="Новая дата" min={min} defaultValue={dateValue(record.start)} required />
      <input className={inputClass} type="time" name="time" aria-label="Новое время" defaultValue={timeValue(record.start)} required />
      <button className={primaryButtonClass} disabled={pending}>Сохранить перенос</button>
    </form>}
    {(section === 'items' || record.services.some((item) => item.kind === 'kitchen') || record.goods.length > 0) && <div className="grid gap-3">
      {[{ name: 'Услуги', items: section === 'items' ? record.services.filter((item) => item.kind !== 'kitchen') : [] },
        { name: 'Кухня', items: record.services.filter((item) => item.kind === 'kitchen') }, { name: 'Товары', items: record.goods }]
        .map(({ name, items }) => items.length > 0 && <div key={name}>
          <h4 className="font-bold">{name}</h4>
          <ul>{items.map((item, index) => <li key={`${item.id}-${index}`} className="flex flex-wrap items-center gap-2">
            <span>{item.title} × {item.quantity} · {formatMoney(item.total)} ₽</span>
            {section === 'items' && canEdit && (!('kind' in item) || item.kind !== 'rental') && <button className={buttonClass} disabled={pending} onClick={() => {
              if (window.confirm(`Удалить «${item.title}» из визита?`)) void save('kind' in item ? { action: 'deleteService', service: item.id } : { action: 'deleteGood', transaction: item.id });
            }}>Удалить</button>}
          </li>)}</ul>
        </div>)}
    </div>}
    {section === 'kitchenComment' && <form className="grid gap-2" onSubmit={(event) => {
      event.preventDefault();
      void save({ action: 'kitchenComment', ...Object.fromEntries(new FormData(event.currentTarget)) });
    }}>
      <label className="grid gap-1">Комментарий повару<textarea defaultValue={record.kitchenComment} className="rounded bg-[#0f0c09] p-2 text-base" name="kitchenComment" maxLength={300} /></label>
      <button className={primaryButtonClass} disabled={pending}>Сохранить комментарий</button>
    </form>}
    {section === 'payments' && <VisitPayment id={record.id} mutate={mutate} />}
    {section === 'goods' && <VisitGoods id={record.id} version={record.version} mutate={mutate} />}
    {['service', 'kitchen', 'extension'].includes(section) && <form className="grid gap-2" onSubmit={(e) => {
      e.preventDefault();
      if (selected) void save({ action: 'addService', service: selected.id, ...Object.fromEntries(new FormData(e.currentTarget)) });
    }}>
      <label className="grid gap-1">Поиск по названию<input className={inputClass} value={query} onChange={(e) => { setQuery(e.target.value); setSelected(null); }} /></label>
      {'error' in catalog && <p role="alert">{catalog.error}</p>}
      {'loading' in catalog && catalog.loading && <p>Загрузка позиций…</p>}
      {shown?.length ? <ul className="flex flex-wrap gap-2">
        {shown.map((item) => <li key={item.id}><button type="button" className={buttonClass} aria-pressed={selected?.id === item.id} onClick={() => setSelected(item)}>{item.title}</button></li>)}
      </ul> : null}
      {section === 'kitchen' && <label className="grid gap-1">Комментарий повару
        <textarea name="kitchenComment" defaultValue={record.kitchenComment} maxLength={300} className="rounded bg-[#0f0c09] p-2 text-base" />
      </label>}
      {selected && <div className="flex flex-wrap items-end gap-2">
        <p>Выбрано · {selected.title}</p>
        {section !== 'extension' && <label className="grid gap-1">Количество<input className={inputClass} type="number" name="quantity" min={1} max={100} defaultValue={1} required /></label>}
        {(section === 'extension' || !selected.price) && <label className="grid gap-1">Цена, ₽<input className={inputClass} type="number" name="price" min="0.01" step="0.01" required /></label>}
        <button className={primaryButtonClass} disabled={pending}>Добавить</button>
      </div>}
    </form>}
  </article>;
}

export default function Journal({ today, min, update, mutate, baths, openClient }: {
  today: string; min?: string; update: number; mutate: Mutation; baths: BathChoice[]; openClient: (client: CustomerTarget) => void;
}) {
  const [date, setDate] = useState(today);
  const [refresh, setRefresh] = useState(0);
  const [booking, setBooking] = useState(false);
  const data = useWorkbench<JournalCard[]>({ view: 'journal', date }, refresh + update);
  return <section className="grid gap-3">
    <div className="flex flex-wrap gap-2"><JournalDate date={date} setDate={setDate} min={min} label="Дата журнала" />
      <button className={buttonClass} onClick={() => setRefresh((value) => value + 1)}>Обновить</button>
      <button className={primaryButtonClass} onClick={() => setBooking((value) => !value)}>Новая запись</button></div>
    {booking && <BookingForm key={date} baths={baths} date={date} min={min} mutate={mutate} onClose={() => setBooking(false)} />}
    {'loading' in data && data.loading && <p role="status">Загрузка расписания…</p>}
    {'error' in data && data.error && <p role="alert">{data.error}</p>}
    {'data' in data && (data.data?.length
      ? data.data.map((item) => <RecordCard key={item.id} record={item} bath={baths.find((bath) => bath.id === item.bathId)} mutate={mutate} openClient={openClient} min={min} />)
      : <p>На эту дату записей нет.</p>)}
  </section>;
}
