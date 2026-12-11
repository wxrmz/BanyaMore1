'use client';

import { useCallback, useEffect, useState } from 'react';
import CleaningBoard from '@/components/admin/CleaningBoard';
import type { AdminRole, WorkerPermissions } from '@/lib/adminRoles';
import type { KitchenEventDto } from '@/lib/kitchen';
import WorkerHistory, { WorkEventList } from '@/components/admin/WorkerHistory';
import WorkerReminder from '@/components/admin/WorkerReminder';
import { vladDateTime } from '@/components/admin/yclients/shared';
import StaffPushSettings from '@/components/admin/StaffPushSettings';

type Session = { authenticated?: boolean; role?: AdminRole; name?: string; login?: string; permissions?: WorkerPermissions };
type Tab = 'cleaning' | 'kitchen' | 'schedule';

const REFRESH_MS = 20_000;
const pillButton = (active: boolean) =>
  `inline-flex min-h-[52px] flex-1 items-center justify-center rounded-lg border px-4 text-base font-extrabold uppercase tracking-[0.08em] transition ${
    active ? 'border-[#d6a15f] bg-[#d6a15f] text-[#15110d]' : 'border-[#d6a15f]/40 bg-[#15110d] text-[#f4eee4]'
  }`;

function KitchenOrder({ order, latest, reload, canRemind }: {
  order: KitchenEventDto; latest: boolean; reload: () => void; canRemind: boolean;
}) {
  const [problem, setProblem] = useState(false);
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  const [pending, setPending] = useState(false);
  const action = async (action: 'start' | 'done' | 'problem') => {
    if (pending) return;
    setPending(true);
    setMessage('');
    try {
      const response = await fetch('/api/worker/kitchen', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: order.id, action, text }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || 'Не удалось обновить заказ.');
      setProblem(false);
      setText('');
      reload();
    } catch (cause) { setMessage(cause instanceof Error ? cause.message : 'Не удалось обновить заказ.'); }
    finally { setPending(false); }
  };
  const gone = order.kind === 'cancelled' || order.kind === 'moved';
  const tone = gone ? 'border-[#e07a5f]/70' : order.kind === 'new' ? 'border-[#d6a15f]' : 'border-[#7fb3d5]/60';
  return (
    <li id={`task-${order.id}`} className={`app-rise rounded-lg border bg-[#15110d] p-5 transition-colors duration-500 ${tone}`}>
      <h3 className={`break-words text-xl font-extrabold uppercase ${gone ? 'text-[#f0a08a]' : ''}`}>
        {order.title} — {order.bathTitle}
      </h3>
      <p className="mt-1 text-lg text-[#b9aea0]">Время заказа: <b className="text-[#f4eee4]">{order.time}</b></p>
      {order.readyAt && <p className="text-base text-[#b9aea0]">Готовность · {vladDateTime(order.readyAt)}</p>}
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
      <WorkEventList events={order.workflow} />
      {latest && !gone && <div className="mt-3 flex flex-wrap gap-2">
        {!order.workflow?.some((item) => item.action === 'start' || item.action === 'done') && <button type="button" disabled={pending} className={pillButton(false)} onClick={() => void action('start')}><span aria-hidden="true">▶</span> Начать</button>}
        {!order.workflow?.some((item) => item.action === 'done') && <button type="button" disabled={pending} className={pillButton(false)} onClick={() => void action('done')}><span aria-hidden="true">✓</span> Завершить</button>}
        <button type="button" disabled={pending} className={pillButton(false)} onClick={() => setProblem((value) => !value)}>Сообщить о проблеме</button>
      </div>}
      {problem && <form className="mt-3 grid gap-2" onSubmit={(e) => { e.preventDefault(); void action('problem'); }}>
        <label className="grid gap-1">Описание<textarea className="rounded bg-[#0f0c09] p-2 text-base" value={text} onChange={(e) => setText(e.target.value)} maxLength={300} required /></label>
        <button disabled={pending || !text.trim()} className={pillButton(true)}>Отправить</button>
      </form>}
      {canRemind && latest && !gone && <WorkerReminder kind="kitchen" task={order.id} initial={`Заказ кухни · ${order.bathTitle}`} />}
      {message && <p role="alert" className="mt-2 text-[#f0b45e]">{message}</p>}
    </li>
  );
}

function KitchenFeed({ focusId, canRemind }: { focusId?: string; canRemind: boolean }) {
  const [day, setDay] = useState<'today' | 'yesterday'>('today');
  const [version, setVersion] = useState(0);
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

  useEffect(() => { if (focusId) document.getElementById(`task-${focusId}`)?.scrollIntoView({ block: 'center' }); }, [focusId, orders]);
  const latest = new Set<string>();
  const current = (orders ?? []).filter((order) => {
    const key = order.id.split('-v')[0];
    if (latest.has(key)) return order.id === focusId;
    latest.add(key);
    return true;
  });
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
      {current.length ? <ul className="grid gap-4">{current.map((order) => <KitchenOrder key={order.id} order={order} canRemind={canRemind}
        latest={(orders ?? []).find((candidate) => candidate.id.split('-v')[0] === order.id.split('-v')[0])?.id === order.id}
        reload={() => { setVersion((value) => value + 1); void load(); }} />)}</ul> : null}
      <WorkerHistory kind="kitchen" update={version} focusId={focusId && !orders?.some((order) => order.id === focusId) ? focusId : undefined} />
    </div>
  );
}

function WorkerSchedule() {
  const [schedule, setSchedule] = useState<{ date: string; free: string; busy: string } | null>(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/worker/schedule', { cache: 'no-store', signal: controller.signal })
      .then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.message || 'Расписание недоступно.');
        if (!controller.signal.aborted) { setSchedule(data); setError(''); }
      }).catch((cause: Error) => { if (!controller.signal.aborted) { setSchedule(null); setError(cause.message); } });
    return () => controller.abort();
  }, [revision]);
  return <section className="grid gap-3">
    <button className={pillButton(false)} onClick={() => setRevision((value) => value + 1)}>Обновить расписание</button>
    {error && <p role="alert">{error}</p>}
    {!schedule && !error && <p role="status">Загрузка расписания…</p>}
    {schedule && <><h2 className="font-bold">{schedule.date} · Владивосток</h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <section><h3 className="font-bold">Свободно</h3><p className="whitespace-pre-line">{schedule.free}</p></section>
        <section><h3 className="font-bold">Занято</h3><p className="whitespace-pre-line">{schedule.busy}</p></section>
      </div></>}
  </section>;
}

export default function WorkerPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [tab, setTab] = useState<Tab>('cleaning');
  const [focusId, setFocusId] = useState<string>();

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
        const query = new URLSearchParams(window.location.search);
        const selected = query.get('tab');
        if (selected === 'cleaning' || selected === 'kitchen' || selected === 'schedule') setTab(selected);
        setFocusId(query.get('task') ?? undefined);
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
  if (!isWorker || session.permissions?.kitchen) tabs.push(['kitchen', 'Кухня']);
  if (isWorker && session.permissions?.schedule) tabs.push(['schedule', 'Бани на день']);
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

        <StaffPushSettings />

        {tabs.length > 1 ? (
          <div className="flex flex-wrap gap-2" role="tablist">
            {tabs.map(([key, label]) => (
              <button key={key} type="button" role="tab" aria-selected={active === key} className={pillButton(active === key)} onClick={() => { setTab(key); setFocusId(undefined); }}>
                {label}
              </button>
            ))}
          </div>
        ) : null}

        <div key={active ?? 'none'} className="app-rise">
          {!active ? <p className="text-lg font-bold text-[#b9aea0]">Вам пока не назначены задачи. Обратитесь к владельцу.</p> : null}
          {active === 'cleaning' ? <CleaningBoard focusId={focusId} canRemind={!isWorker} /> : null}
          {active === 'kitchen' ? <KitchenFeed focusId={focusId} canRemind={!isWorker} /> : null}
          {active === 'schedule' ? <WorkerSchedule /> : null}
        </div>
      </div>
    </main>
  );
}
