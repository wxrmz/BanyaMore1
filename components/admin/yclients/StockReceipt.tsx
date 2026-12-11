'use client';

import { useState } from 'react';
import { buttonClass, formatMoney, inputClass, primaryButtonClass } from '@/components/finance/FinanceShell';
import { shiftIsoDate } from '@/lib/adminDateRange';
import type { stockView } from '@/lib/yclientsStock';
import { panel, timeValue, useWorkbench, vladDateTime, type Mutation } from './shared';

const freshId = () => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (value) => value.toString(16).padStart(2, '0')).join('').padEnd(36, '0');
type Row = { id: number; title: string; quantity: string; price: string };

export default function StockReceipt({ today, update, mutate }: { today: string; update: number; mutate: Mutation }) {
  const [version, setVersion] = useState(0);
  const response = useWorkbench<Awaited<ReturnType<typeof stockView>>>({ view: 'stock' }, update + version);
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [paid, setPaid] = useState(false);
  const [requestId, setRequestId] = useState(freshId);
  const [pending, setPending] = useState(false);
  const data = 'data' in response ? response.data : undefined;
  const save = async (body: Record<string, unknown>, reset?: HTMLFormElement) => {
    if (pending) return;
    setPending(true);
    try {
      await mutate(body);
      if (reset) { reset.reset(); setRows([]); setPaid(false); setRequestId(freshId()); }
    } catch { setVersion((value) => value + 1); }
    finally { setPending(false); }
  };
  if ('error' in response && response.error) return <p role="alert">{response.error}</p>;
  if (!data) return <p role="status">Загрузка склада…</p>;
  const total = rows.reduce((sum, item) => sum + Number(item.quantity) * Number(item.price), 0);
  return <section className={`${panel} grid gap-4`}>
    <h2 className="font-extrabold">Приход товаров и расходников</h2>
    {data.warnings.filter((item) => item.id === 'catalog:2' || item.id === 'catalog:3' || item.id === 'stock:history').map((item) => <p role="status" key={item.id}>{item.source} · {item.message}</p>)}
    <form className="grid gap-3" onSubmit={(e) => {
      e.preventDefault();
      const form = e.currentTarget;
      void save({ ...Object.fromEntries(new FormData(form)), action: 'createReceipt', requestId, items: rows, paid }, form);
    }}>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="grid gap-1">Дата<input type="date" name="date" min={shiftIsoDate(today, -1)} max={today} defaultValue={today} required className={inputClass} /></label>
        <label className="grid gap-1">Время<input type="time" name="time" defaultValue={timeValue(Date.now())} required className={inputClass} /></label>
        <label className="grid gap-1">Склад<select name="storage" className={inputClass} required defaultValue=""><option value="" disabled>Выберите склад</option>
          {data.storages.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
        <label className="grid gap-1">Сотрудник<select name="staff" className={inputClass} required defaultValue={data.staff.find((item) => item.title === 'Малая баня')?.id ?? ''}>
          <option value="" disabled>Выберите сотрудника</option>{data.staff.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
      </div>
      <label className="grid gap-1">Поиск товаров<input type="search" value={query} onChange={(event) => setQuery(event.target.value)} className={inputClass} /></label>
      <ul className="flex flex-wrap gap-2">{query.trim() && data.goods.filter((good) => good.title.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 25).map((item) => (
        <li key={item.id}><button type="button" className={buttonClass} disabled={rows.some((row) => row.id === item.id)}
          onClick={() => setRows((current) => [...current, { id: item.id, title: item.title, quantity: '1', price: '' }])}>{item.title}</button></li>
      ))}</ul>
      {rows.map((row) => (
        <div key={row.id} className="grid gap-2 rounded border border-white/15 p-2 sm:grid-cols-2">
          <p className="font-bold sm:col-span-2">{row.title}</p>
          <label className="grid gap-1">Количество<input className={inputClass} type="number" min=".001" step="any" required value={row.quantity} onChange={(e) =>
            setRows((items) => items.map((item) => item.id === row.id ? { ...item, quantity: e.target.value } : item))} /></label>
          <label className="grid gap-1">Закупочная цена, ₽<input className={inputClass} type="number" min={paid ? '.01' : '0'} step=".01" required={paid} value={row.price} onChange={(e) =>
            setRows((items) => items.map((item) => item.id === row.id ? { ...item, price: e.target.value } : item))} /></label>
          <button type="button" className={buttonClass} onClick={() => setRows((items) => items.filter((item) => item.id !== row.id))}>Убрать позицию</button>
        </div>
      ))}
      <label className="flex items-center gap-2"><input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />С оплатой · {formatMoney(total)} ₽</label>
      {paid && <label className="grid gap-1">Касса<select className={inputClass} name="account" required defaultValue=""><option value="" disabled>Выберите кассу</option>
        {data.accounts.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>}
      <label className="grid gap-1">Комментарий<textarea name="comment" maxLength={600} className="rounded bg-[#0f0c09] p-2 text-base" /></label>
      <button className={primaryButtonClass} disabled={pending || !rows.length}>Оформить приход</button>
    </form>
    <h3 className="font-bold">Приходы за сегодня и вчера</h3>
    {!data.history.length && <p>Приходов за этот период нет.</p>}
    <ul className="grid gap-3">{data.history.map((receipt) => <li key={receipt.key} className="rounded border border-white/15 p-3">
      <h4 className="font-bold">Приход {receipt.number ?? receipt.documentId ?? '· номер не подтверждён'} · {receipt.storage}</h4>
      <p>{vladDateTime(receipt.date)} · {receipt.editable ? receipt.paid ? 'С оплатой' : 'Без оплаты' : 'Документ YCLIENTS'} · {receipt.state === 'confirmed' ? 'Подтверждён' : 'Требуется сверка'}</p>
      <ul>{receipt.rows.map((item) => <li key={item.id} className="my-2 flex flex-wrap items-center gap-2">
        <span>{item.title ?? 'Товар'} × {item.quantity} · остаток {item.stock == null ? '—' : `${item.stock} ${item.unit}`}</span>
        {receipt.editable && receipt.state === 'confirmed' && !receipt.removal && <button className={buttonClass} disabled={pending} onClick={() => {
          if (window.confirm('Удалить позицию из прихода?')) void save({ action: 'deleteReceiptItem', requestId: receipt.key, transaction: item.id });
        }}>Удалить позицию</button>}
      </li>)}</ul>
      {receipt.removal && <button className={buttonClass} disabled={pending} onClick={() => void save({
        action: receipt.removal?.transaction ? 'deleteReceiptItem' : 'deleteReceipt', requestId: receipt.key, transaction: receipt.removal?.transaction,
      })}>Завершить удаление</button>}
      {receipt.state === 'pending' && <button className={buttonClass} disabled={pending} onClick={() =>
        void save({ action: 'createReceipt', requestId: receipt.key })}>Сверить и продолжить</button>}
      {receipt.editable && receipt.state === 'confirmed' && !receipt.removal && <button className={buttonClass} disabled={pending} onClick={() => {
        if (window.confirm('Удалить весь приход?')) void save({ action: 'deleteReceipt', requestId: receipt.key });
      }}>Удалить приход</button>}
    </li>)}</ul>
  </section>;
}
