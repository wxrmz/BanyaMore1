'use client';

import { useCallback, useEffect, useState } from 'react';
import WorkerHistory from './WorkerHistory';
import WorkerReminder from './WorkerReminder';
import type { CleaningTaskDto } from '@/lib/cleaning';

const REFRESH_MS = 20_000;
const PROBLEM_MAX = 300;

const primaryButton = 'inline-flex min-h-[56px] flex-1 items-center justify-center rounded-lg border border-[#d6a15f] bg-[#d6a15f] px-5 text-base font-extrabold uppercase tracking-[0.08em] text-[#15110d] transition disabled:pointer-events-none disabled:opacity-55';
const secondaryButton = 'inline-flex min-h-[56px] flex-1 items-center justify-center rounded-lg border border-[#d6a15f]/50 px-5 text-base font-extrabold uppercase tracking-[0.08em] text-[#f4eee4] transition hover:border-[#d6a15f] hover:bg-[#d6a15f]/10 disabled:pointer-events-none disabled:opacity-55';
const cardClass = 'rounded-lg border bg-[#15110d] p-5';

const statusTone: Record<CleaningTaskDto['status'], string> = {
  waiting: 'border-[#d6a15f]/50 text-[#d6a15f]',
  in_progress: 'border-[#7fb3d5]/60 text-[#9fd0f0]',
  done: 'border-[#7fbf7f]/60 text-[#a6dca6]',
  problem: 'border-[#e07a5f]/70 text-[#f0a08a]',
};

function TaskCard({ task, onChanged, canRemind }: { task: CleaningTaskDto; onChanged: () => void; canRemind: boolean }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [problemOpen, setProblemOpen] = useState(false);
  const [problem, setProblem] = useState('');

  async function act(action: 'start' | 'done' | 'problem', text?: string) {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(`/api/worker/cleaning/${encodeURIComponent(task.id)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, text }),
        cache: 'no-store',
      });
      const payload = (await response.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      if (!response.ok || !payload.ok) throw new Error(payload.message || 'Не удалось сохранить.');
      setProblemOpen(false);
      setProblem('');
      onChanged();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Ошибка.');
    } finally {
      setBusy(false);
    }
  }

  const alert = task.status !== 'done' && (task.overdue || task.urgent);
  return (
    <li id={`task-${task.id}`} className={`app-rise ${cardClass} transition-[border-color,opacity] duration-500 ${alert ? 'border-[#e07a5f]/70' : 'border-[#d6a15f]/35'} ${task.status === 'done' ? 'opacity-60' : ''}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <h3 className="text-2xl font-extrabold">{task.bathTitle}</h3>
        <div className="flex flex-wrap gap-2">
          {task.urgent && task.status !== 'done' ? <span className="rounded-full border border-[#e07a5f]/70 px-3 py-1 text-xs font-extrabold uppercase tracking-[0.1em] text-[#f0a08a]">Срочно</span> : null}
          {task.overdue ? <span className="rounded-full border border-[#e07a5f]/70 px-3 py-1 text-xs font-extrabold uppercase tracking-[0.1em] text-[#f0a08a]">Просрочено</span> : null}
        </div>
      </div>
      {task.previousEndClock ? (
        <p className="mt-2 rounded-lg bg-[#d6a15f]/15 px-3 py-2 text-base font-bold text-[#f0b45e]">
          Время уборки изменилось: было {task.previousEndClock}
        </p>
      ) : null}
      <dl className="mt-3 grid gap-1 text-lg">
        <div><dt className="inline text-[#b9aea0]">Окончание бронирования: </dt><dd className="inline font-extrabold">{task.bookingEndClock}</dd></div>
        <div><dt className="inline text-[#b9aea0]">Следующее бронирование: </dt><dd className="inline font-extrabold">{task.nextStartClock ?? 'нет'}</dd></div>
        <div>
          <dt className="inline text-[#b9aea0]">Время для уборки: </dt>
          <dd className="inline font-extrabold">
            {task.availableLabel}
          </dd>
        </div>
        <div>
          <dt className="inline text-[#b9aea0]">Статус: </dt>
          <dd className="inline">
            <span className={`rounded-full border px-3 py-0.5 text-base font-extrabold ${statusTone[task.status]}`}>{task.statusLabel}</span>
          </dd>
        </div>
      </dl>
      {task.problem ? <p className="mt-3 break-words rounded-lg border border-[#e07a5f]/50 px-3 py-2 text-base text-[#f0a08a]">Проблема: {task.problem}</p> : null}
      {task.updatedBy ? <p className="mt-2 text-sm text-[#b9aea0]">Отметил(а): {task.updatedBy}</p> : null}

      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        {task.status !== 'in_progress' && task.status !== 'done' ? (
          <button type="button" disabled={busy} className={primaryButton} onClick={() => act('start')}>Начать уборку</button>
        ) : null}
        {task.status !== 'done' ? (
          <button type="button" disabled={busy} className={task.status === 'in_progress' ? primaryButton : secondaryButton} onClick={() => act('done')}>Завершить</button>
        ) : null}
        {!problemOpen ? (
          <button type="button" disabled={busy} className={secondaryButton} onClick={() => setProblemOpen(true)}>Сообщить о проблеме</button>
        ) : null}
      </div>
      {problemOpen ? (
        <form
          className="mt-3 grid gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            void act('problem', problem.trim());
          }}
        >
          <label className="block">
            <span className="text-sm font-bold uppercase tracking-[0.12em] text-[#b9aea0]">Что случилось?</span>
            <textarea
              value={problem}
              maxLength={PROBLEM_MAX}
              rows={3}
              onChange={(event) => setProblem(event.target.value)}
              className="mt-2 block w-full rounded-lg border border-[#d6a15f]/35 bg-[#0f0c09] p-3 text-base text-[#f4eee4] outline-none focus:border-[#d6a15f]"
            />
          </label>
          <div className="flex gap-3">
            <button type="submit" disabled={busy || !problem.trim()} className={primaryButton}>Отправить</button>
            <button type="button" disabled={busy} className={secondaryButton} onClick={() => setProblemOpen(false)}>Отмена</button>
          </div>
        </form>
      ) : null}
      {canRemind && <WorkerReminder kind="cleaning" task={task.id} initial={`Уборка · ${task.bathTitle}`} />}
      <p aria-live="polite" className="mt-2 min-h-[20px] text-sm font-semibold text-[#f0b45e]">{message}</p>
    </li>
  );
}

/** Current state per bath: a released unfinished task first, otherwise the next upcoming one. */
function BathSummary({ tasks }: { tasks: CleaningTaskDto[] }) {
  const baths = Array.from(new Set(tasks.map((task) => task.bathTitle)));
  if (!baths.length) return null;
  return (
    <ul className="grid gap-3 sm:grid-cols-3">
      {baths.map((bath) => {
        const own = tasks.filter((task) => task.bathTitle === bath);
        const current = own.find((task) => task.released && task.status !== 'done')
          ?? own.find((task) => !task.released)
          ?? own[own.length - 1];
        return (
          <li key={bath} className={`${cardClass} border-[#d6a15f]/35`}>
            <p className="text-lg font-extrabold">{bath}</p>
            <p className="mt-1 text-base text-[#b9aea0]">
              {current.released ? 'Освободилась в' : 'Освободится в'} {current.bookingEndClock}
            </p>
            <span className={`mt-2 inline-block rounded-full border px-3 py-0.5 text-sm font-extrabold ${statusTone[current.status]}`}>
              {current.overdue ? 'просрочено' : current.statusLabel}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export default function CleaningBoard({ summary = false, focusId, canRemind = summary }: { summary?: boolean; focusId?: string; canRemind?: boolean }) {
  const [tasks, setTasks] = useState<CleaningTaskDto[] | null>(null);
  const [error, setError] = useState('');
  const [failing, setFailing] = useState(false);
  const [version, setVersion] = useState(0);

  const load = useCallback(async () => {
    try {
      const response = await fetch('/api/worker/cleaning', { cache: 'no-store' });
      const payload = (await response.json().catch(() => ({}))) as { ok?: boolean; message?: string; tasks?: CleaningTaskDto[]; failing?: boolean };
      if (!response.ok || !payload.ok) throw new Error(payload.message || 'Не удалось загрузить задачи.');
      setTasks(payload.tasks ?? []);
      setFailing(Boolean(payload.failing));
      setError('');
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Нет связи.');
    }
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(() => { if (document.visibilityState === 'visible') void load(); }, REFRESH_MS);
    return () => clearInterval(timer);
  }, [load]);

  useEffect(() => {
    if (focusId && tasks) document.getElementById(`task-${focusId}`)?.scrollIntoView({ block: 'center' });
  }, [focusId, tasks]);

  const problems = tasks?.filter((task) => task.status === 'problem') ?? [];
  return (
    <div className="grid gap-4">
      {error ? <p className="text-base font-semibold text-[#f0b45e]">{error}</p> : null}
      {failing ? <p className="text-base font-semibold text-[#f0b45e]">Нет связи с YCLIENTS — показаны последние известные данные.</p> : null}
      {tasks === null && !error ? <p className="text-lg font-bold text-[#b9aea0]">Загрузка…</p> : null}
      {tasks?.length === 0 ? <p className="text-lg font-bold text-[#b9aea0]">На сегодня уборок нет.</p> : null}
      {summary && tasks ? <BathSummary tasks={tasks} /> : null}
      {summary && problems.length ? (
        <div className={`${cardClass} border-[#e07a5f]/70`}>
          <p className="text-[13px] font-extrabold uppercase tracking-[0.18em] text-[#f0a08a]">Сообщения о проблемах</p>
          <ul className="mt-2 grid gap-2">
            {problems.map((task) => (
              <li key={task.id} className="break-words text-base">
                <b>{task.bathTitle}, {task.bookingEndClock}:</b> {task.problem} {task.updatedBy ? <span className="text-[#b9aea0]">— {task.updatedBy}</span> : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {tasks?.length ? (
        <ul className="grid gap-4 lg:grid-cols-2">
          {tasks.map((task) => <TaskCard key={task.id} task={task} onChanged={() => { setVersion((value) => value + 1); void load(); }} canRemind={canRemind} />)}
        </ul>
      ) : null}
      <WorkerHistory kind="cleaning" update={version} focusId={focusId && !tasks?.some((task) => task.id === focusId) ? focusId : undefined} />
    </div>
  );
}
