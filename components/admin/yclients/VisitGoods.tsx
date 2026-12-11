'use client';

import { useState } from 'react';
import { buttonClass, inputClass, primaryButtonClass } from '@/components/finance/FinanceShell';
import type { saleStock } from '@/lib/yclientsStock';
import { useWorkbench, type Mutation } from './shared';

export default function VisitGoods({ id, version, mutate }: { id: number; version: string; mutate: Mutation }) {
  const [query, setQuery] = useState('');
  const [good, setGood] = useState(0);
  const [storage, setStorage] = useState(0);
  const [pending, setPending] = useState(false);
  const response = useWorkbench<Awaited<ReturnType<typeof saleStock>>>({ view: 'saleStock' });
  const catalog = 'data' in response ? response.data : null;
  const part = catalog?.goods.find((item) => item.id === good);
  const stock = part?.amounts.find((row) => Number(row.storage_id) === storage)?.amount;
  return <form className="grid gap-2 border-t border-white/15 pt-3" onSubmit={async (event) => {
    event.preventDefault();
    if (pending) return;
    const form = Object.fromEntries(new FormData(event.currentTarget));
    setPending(true);
    try { await mutate({ ...form, action: 'addGood', id, version, goodId: good, storage }); setGood(0); setQuery(''); }
    catch { /* Shown by the workbench. */ } finally { setPending(false); }
  }}>
    <label className="grid gap-1">Поиск товара<input type="search" className={inputClass} value={query} onChange={(event) => { setQuery(event.target.value); setGood(0); }} /></label>
    {'error' in response && <p role="alert">{response.error}</p>}
    {'loading' in response && response.loading && <p role="status">Загрузка товаров…</p>}
    <ul className="flex flex-wrap gap-2">{catalog?.goods.filter((item) => item.title.toLowerCase().includes(query.trim().toLowerCase())).slice(0, 35).map((item) => (
      <li key={item.id}><button type="button" className={buttonClass} aria-pressed={item.id === good} onClick={() => setGood(item.id)}>{item.title}</button></li>
    ))}</ul>
    {part && <div className="flex flex-wrap items-end gap-2">
      <p>{part.title}</p>
      <label className="grid gap-1">Склад
        <select aria-label="Склад" className={inputClass} value={storage} onChange={(event) => setStorage(Number(event.target.value))}>
          <option value={0}>Выберите склад</option>
          {catalog?.storages.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
      </label>
      <p>Остаток · {stock ?? '—'}</p>
      <label className="grid gap-1">Количество<input className={inputClass} type="number" name="quantity" min="1" max={part.serial ? 1 : stock ?? undefined} defaultValue="1" required /></label>
      {part.serial && <label className="grid gap-1">Серийный номер<input className={inputClass} name="serial" required maxLength={120} /></label>}
      <button className={primaryButtonClass} disabled={pending || !storage || !stock}>Добавить товар</button>
    </div>}
  </form>;
}
