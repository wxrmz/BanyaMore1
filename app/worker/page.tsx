'use client';

import { useCallback, useEffect, useState } from 'react';
import CleaningBoard from '@/components/admin/CleaningBoard';
import type { AdminRole, WorkerPermissions } from '@/lib/adminRoles';
import type { KitchenEventDto } from '@/lib/kitchen';
import { getExistingSubscription, isIosNeedsInstall, isPushSupported, subscribePush } from '@/lib/pushClient';

type Session = { authenticated?: boolean; role?: AdminRole; name?: string; login?: string; permissions?: WorkerPermissions };
type Tab = 'cleaning' | 'kitchen';

const REFRESH_MS = 20_000;
const cardClass = 'rounded-lg border border-[#d6a15f]/35 bg-[#15110d] p-5';
const pillButton = (active: boolean) =>
  `inline-flex min-h-[52px] flex-1 items-center justify-center rounded-lg border px-4 text-base font-extrabold uppercase tracking-[0.08em] transition ${
    active ? 'border-[#d6a15f] bg-[#d6a15f] text-[#15110d]' : 'border-[#d6a15f]/40 bg-[#15110d] text-[#f4eee4]'
  }`;

async function sendSubscription(subscription: unknown) {
  const response = await fetch('/api/worker/push', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ subscription }),
  });
  if (!response.ok) throw new Error('Не удалось сохранить подписку.');
}

type PushState = 'checking' | 'unsupported' | 'ios-install' | 'denied' | 'enabled' | 'off';

function PushBlock() {
  const [state, setState] = useState<PushState>('checking');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let ignore = false;
    (async () => {
      if (isIosNeedsInstall()) return 'ios-install' as const;
      if (!isPushSupported()) return 'unsupported' as const;
      if (Notification.permission === 'denied') return 'denied' as const;
      const existing = Notification.permission === 'granted' ? await getExistingSubscription() : null;
      // Re-send on every open: the browser may have rotated the subscription.
      if (existing) await sendSubscription(existing).catch(() => undefined);
      return existing ? 'enabled' as const : 'off' as const;
    })()
      .then((next) => { if (!ignore) setState(next); })
      .catch(() => { if (!ignore) setState('off'); });
    return () => { ignore = true; };
  }, []);

  async function enable() {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/worker/push', { cache: 'no-store' });
      const payload = (await response.json().catch(() => ({}))) as { ok?: boolean; publicKey?: string; message?: string };
      if (!response.ok || !payload.publicKey) throw new Error(payload.message || 'Уведомления временно недоступны.');
      await sendSubscription(await subscribePush(payload.publicKey));
      setState('enabled');
      setMessage('Уведомления включены.');
    } catch (error) {
      if (typeof Notification !== 'undefined' && Notification.permission === 'denied') setState('denied');
      setMessage(error instanceof Error ? error.message : 'Не удалось включить уведомления.');
    } finally {
      setBusy(false);
    }
  }

  if (state === 'checking') return null;
  return (
    <section className={`${cardClass} ${state === 'enabled' ? '' : 'border-[#d6a15f]'}`}>
      <p className="text-[13px] font-extrabold uppercase tracking-[0.18em] text-[#d6a15f]">Уведомления</p>
      {state === 'enabled' ? (
        <p className="mt-2 text-lg font-bold text-[#a6dca6]">Включены на этом устройстве.</p>
      ) : state === 'ios-install' ? (
        <div className="mt-2 grid gap-2 text-base text-[#f4eee4]">
          <p className="text-lg font-bold">На iPhone уведомления работают только с экрана «Домой».</p>
          <ol className="list-decimal pl-5 text-[#b9aea0]">
            <li>Откройте эту страницу в Safari.</li>
            <li>Нажмите «Поделиться» → «На экран „Домой“».</li>
            <li>Откройте приложение с иконки и нажмите «Включить уведомления».</li>
          </ol>
        </div>
      ) : state === 'unsupported' ? (
        <p className="mt-2 text-base text-[#b9aea0]">Этот браузер не поддерживает уведомления. Откройте страницу в Chrome или Safari.</p>
      ) : state === 'denied' ? (
        <p className="mt-2 text-base text-[#f0a08a]">Уведомления запрещены. Разрешите их в настройках браузера для этого сайта и обновите страницу.</p>
      ) : (
        <>
          <p className="mt-2 text-base text-[#b9aea0]">Чтобы узнавать о задачах сразу, даже при закрытой странице.</p>
          <button
            type="button"
            disabled={busy}
            onClick={enable}
            className="mt-3 inline-flex min-h-[56px] w-full items-center justify-center rounded-lg border border-[#d6a15f] bg-[#d6a15f] px-5 text-base font-extrabold uppercase tracking-[0.08em] text-[#15110d] disabled:opacity-55"
          >
            {busy ? 'Подключение…' : 'Включить уведомления'}
          </button>
        </>
      )}
      <p aria-live="polite" className="mt-2 min-h-[20px] text-sm font-semibold text-[#f0b45e]">{message}</p>
    </section>
  );
}

function KitchenOrder({ order }: { order: KitchenEventDto }) {
  const gone = order.kind === 'cancelled' || order.kind === 'moved';
  const tone = gone ? 'border-[#e07a5f]/70' : order.kind === 'new' ? 'border-[#d6a15f]' : 'border-[#7fb3d5]/60';
  return (
    <li className={`app-rise rounded-lg border bg-[#15110d] p-5 transition-colors duration-500 ${tone}`}>
      <h3 className={`break-words text-xl font-extrabold uppercase ${gone ? 'text-[#f0a08a]' : ''}`}>
        {order.title} — {order.bathTitle}
      </h3>
      <p className="mt-1 text-lg text-[#b9aea0]">Время заказа: <b className="text-[#f4eee4]">{order.time}</b></p>
      {order.movedFrom ? <p className="text-base text-[#b9aea0]">Перенесён из: {order.movedFrom}</p> : null}
      {order.movedTo ? <p className="text-lg font-bold text-[#f0a08a]">Перенесён на: {order.movedTo}</p> : null}
      {order.changes.length ? (
        <ul className="mt-3 grid gap-1 rounded-lg bg-[#7fb3d5]/10 p-3 text-base">
          {order.changes.map((change) => (
            <li key={`${change.name}-${change.weight}`}>
              {change.name}{change.weight ? ` (${change.weight})` : ''}: {change.before} → <b>{change.after} шт.</b>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-3 text-sm font-bold uppercase tracking-[0.12em] text-[#b9aea0]">{gone ? 'Был заказ' : 'Состав заказа'}</p>
      <ul className={`mt-1 grid gap-1 text-lg ${gone ? 'line-through opacity-70' : ''}`}>
        {order.items.map((item) => (
          <li key={`${item.name}-${item.weight}`}>
            {item.name}{item.weight ? <span className="text-[#b9aea0]"> · {item.weight}</span> : null} — <b>{item.qty} шт.</b>
          </li>
        ))}
      </ul>
      {order.comment && !gone ? <p className="mt-3 break-words text-lg">Комментарий: {order.comment}</p> : null}
    </li>
  );
}

function KitchenFeed() {
  const [day, setDay] = useState<'today' | 'yesterday'>('today');
  const [orders, setOrders] = useState<KitchenEventDto[] | null>(null);
  const [error, setError] = useState('');
  const [failing, setFailing] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/worker/kitchen?day=${day}`, { cache: 'no-store' });
      const payload = (await response.json().catch(() => ({}))) as { ok?: boolean; message?: string; orders?: KitchenEventDto[]; failing?: boolean };
      if (!response.ok || !payload.ok) throw new Error(payload.message || 'Не удалось загрузить заказы.');
      setOrders(payload.orders ?? []);
      setFailing(Boolean(payload.failing));
      setError('');
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Нет связи.');
    }
  }, [day]);

  useEffect(() => {
    setOrders(null);
    void load();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  return (
    <div className="grid gap-4">
      <div className="flex gap-2">
        <button type="button" className={pillButton(day === 'today')} onClick={() => setDay('today')}>Сегодня</button>
        <button type="button" className={pillButton(day === 'yesterday')} onClick={() => setDay('yesterday')}>Вчера</button>
      </div>
      {error ? <p className="text-base font-semibold text-[#f0b45e]">{error}</p> : null}
      {failing ? <p className="text-base font-semibold text-[#f0b45e]">Нет связи с YCLIENTS — новые заказы могут прийти с задержкой.</p> : null}
      {orders === null && !error ? <p className="text-lg font-bold text-[#b9aea0]">Загрузка…</p> : null}
      {orders?.length === 0 ? <p className="text-lg font-bold text-[#b9aea0]">Заказов нет.</p> : null}
      {orders?.length ? <ul className="grid gap-4">{orders.map((order) => <KitchenOrder key={order.id} order={order} />)}</ul> : null}
    </div>
  );
}

export default function WorkerPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [tab, setTab] = useState<Tab>('cleaning');

  useEffect(() => {
    let ignore = false;
    fetch('/api/admin/session', { cache: 'no-store' })
      .then((response) => response.json() as Promise<Session>)
      .then((payload) => {
        if (ignore) return;
        const allowed = payload.authenticated && ['worker', 'owner', 'director', 'admin'].includes(payload.role ?? '');
        if (!allowed) {
          window.location.replace('/admin/calendar-note');
          return;
        }
        setSession(payload);
        if (payload.role === 'worker' && !payload.permissions?.cleaning) setTab('kitchen');
      })
      .catch(() => { if (!ignore) window.location.replace('/admin/calendar-note'); });
    return () => { ignore = true; };
  }, []);

  async function logout() {
    await fetch('/api/admin/logout', { method: 'POST' }).catch(() => undefined);
    window.location.assign('/admin/calendar-note');
  }

  if (!session) {
    return <main className="admin-page min-h-screen bg-[#080706] px-4 py-20 text-center text-base font-bold text-[#b9aea0]">Проверка доступа…</main>;
  }

  const isWorker = session.role === 'worker';
  const tabs: Array<[Tab, string]> = [];
  if (!isWorker || session.permissions?.cleaning) tabs.push(['cleaning', 'Уборка']);
  // Kitchen API admits kitchen workers and owners, not admins.
  if (isWorker ? session.permissions?.kitchen : session.role !== 'admin') tabs.push(['kitchen', 'Кухня']);
  const active = tabs.some(([key]) => key === tab) ? tab : tabs[0]?.[0];

  return (
    <main className="admin-page min-h-screen bg-[#080706] px-4 pb-12 pt-6 text-[#f4eee4] sm:px-6">
      <div className="mx-auto grid w-full max-w-3xl gap-5">
        <header className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[13px] font-extrabold uppercase tracking-[0.18em] text-[#d6a15f]">Баня Море</p>
            <p className="truncate text-xl font-extrabold">{session.name || session.login}</p>
          </div>
          <button
            type="button"
            onClick={logout}
            className="inline-flex min-h-[48px] shrink-0 items-center justify-center rounded-lg border border-[#d6a15f]/50 px-4 text-base font-extrabold uppercase tracking-[0.08em] text-[#f4eee4]"
          >
            Выйти
          </button>
        </header>

        {isWorker ? <PushBlock /> : null}

        {tabs.length > 1 ? (
          <div className="flex gap-2" role="tablist">
            {tabs.map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={active === key} className={pillButton(active === key)} onClick={() => setTab(key)}>
                {label}
              </button>
            ))}
          </div>
        ) : null}

        <div key={active ?? 'none'} className="app-rise">
          {!active ? <p className="text-lg font-bold text-[#b9aea0]">Вам пока не назначены задачи. Обратитесь к владельцу.</p> : null}
          {active === 'cleaning' ? <CleaningBoard /> : null}
          {active === 'kitchen' ? <KitchenFeed /> : null}
        </div>
      </div>
    </main>
  );
}
