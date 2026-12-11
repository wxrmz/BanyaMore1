'use client';

import { useEffect, useState } from 'react';
import type { DailyReport } from '@/lib/yclientsReports';
import { buttonClass, formatMoney } from '@/components/finance/FinanceShell';

type ImageRow = { label: string; amount: string; comment?: string };
const money = (value: number) => `${formatMoney(value)} ₽`;
const imageLabels = ['Финансовые итоги', 'Расшифровка расходов', 'Чеки'] as const;

function rowsFor(report: DailyReport, index: number): ImageRow[] {
  if (index === 0) return [
    { label: 'Приход', amount: money(report.income) },
    { label: 'Расход', amount: money(report.expense) },
    { label: 'Предоплаты', amount: money(report.prepayments) },
    { label: 'Безналичная оплата', amount: `${money(report.cashless)} (терминал ${money(report.terminal)})` },
    { label: 'Сдал', amount: money(report.surrendered) },
  ];
  if (index === 1) return [
    ...report.expenses.map((row) => ({ label: row.title, amount: money(row.amount), comment: row.comments.join(' · ') })),
    { label: 'Всего расходов', amount: money(report.expense) },
  ];
  return [
    ...report.checks.map((row) => ({ label: `${money(row.denomination)} × ${row.quantity}`, amount: money(row.total) })),
    ...(report.unclassifiedChecks ? [{ label: 'КПП без разбивки по номиналам', amount: money(report.unclassifiedChecks) }] : []),
    { label: 'Всего чеков', amount: money(report.checks.reduce((sum, row) => sum + row.total, report.unclassifiedChecks)) },
  ];
}

const wrap = (ctx: CanvasRenderingContext2D, value: string, width: number) => {
  const lines: string[] = [];
  let line = '';
  for (const word of value.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width <= width) { line = next; continue; }
    if (line) lines.push(line);
    line = '';
    for (const character of word) {
      if (ctx.measureText(line + character).width > width) { lines.push(line); line = ''; }
      line += character;
    }
  }
  if (line) lines.push(line);
  return lines;
};

function renderPng(report: DailyReport, index: number, warning: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 900;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Браузер не может сформировать изображение.');
  ctx.font = '600 21px system-ui';
  const rows = rowsFor(report, index).map((row) => ({ ...row, labels: wrap(ctx, row.label, 410), details: row.comment ? wrap(ctx, row.comment, 810) : [] }));
  const notes = warning ? wrap(ctx, warning, 810) : [];
  canvas.height = 136 + rows.reduce((sum, row) => sum + 20 + row.labels.length * 28 + row.details.length * 26, 0) + notes.length * 28;
  ctx.fillStyle = '#15110d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#d6a15f';
  ctx.font = 'bold 32px system-ui';
  ctx.fillText(imageLabels[index], 36, 54);
  ctx.font = '600 21px system-ui';
  ctx.fillText(report.date.split('-').reverse().join('.'), 36, 92);
  let y = 116;
  for (const row of rows) {
    ctx.strokeStyle = '#6b5137';
    ctx.beginPath();
    ctx.moveTo(36, y);
    ctx.lineTo(864, y);
    ctx.stroke();
    ctx.fillStyle = '#f4eee4';
    ctx.textAlign = 'right';
    ctx.fillText(row.amount, 864, y + 32);
    ctx.textAlign = 'left';
    for (const label of row.labels) { ctx.fillText(label, 36, y + 32); y += 28; }
    ctx.fillStyle = '#b9aea0';
    for (const detail of row.details) { ctx.fillText(detail, 36, y + 30); y += 26; }
    y += 20;
  }
  ctx.fillStyle = '#f0b45e';
  for (const note of notes) { ctx.fillText(note, 36, y + 15); y += 28; }
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Не удалось создать PNG.')), 'image/png');
  });
}

export default function DailyReportImages({ report, warning = '', validUntil, deadline }: {
  report: DailyReport; warning?: string; validUntil?: string | null; deadline?: number | null;
}) {
  const [file, setFile] = useState<{ url: string; name: string } | null>(null);
  const [message, setMessage] = useState('');
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.url); }, [file]);
  const expired = () => (deadline != null && performance.now() >= deadline) || Boolean(validUntil && Date.now() >= Date.parse(validUntil));
  const exportImage = async (index: number) => {
    if (expired()) { setFile(null); setMessage('Доступ к этой дате закрыт.'); return; }
    setFile(null);
    setMessage('');
    try {
      const image = renderPng(report, index, warning);
      if (navigator.clipboard?.write && typeof ClipboardItem !== 'undefined') {
        try {
          await navigator.clipboard.write([new ClipboardItem({ 'image/png': image })]);
          setMessage('PNG скопирован.');
          return;
        } catch { /* Local HTTP and browsers without image clipboard use the download link. */ }
      }
      const png = await image;
      if (!expired()) setFile({ url: URL.createObjectURL(png), name: `${imageLabels[index]} ${report.date}.png` });
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'Не удалось сформировать PNG.');
    }
  };
  return <div className="my-3 flex flex-wrap gap-2">
    {imageLabels.map((label, index) => <button key={label} type="button" className={buttonClass} onClick={() => void exportImage(index)}>
      {label} · PNG
    </button>)}
    {file && <>
      <a className={buttonClass} href={file.url} download={file.name}>Скачать PNG</a>
      <a className={buttonClass} href={file.url} target="_blank" rel="noreferrer">Открыть PNG</a>
    </>}
    {message && <p role="status" className="w-full">{message}</p>}
  </div>;
}
