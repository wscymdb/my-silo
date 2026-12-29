import { useEffect, useState } from 'react';
import { Check, ChevronDown, Upload, X } from 'lucide-react';
import { formatSize } from '../../../lib/formatSize';
import type { UploadTask } from '../../UploadProvider';

const labels = {
  queued: '等待中',
  uploading: '上传中',
  processing: '处理中',
  completed: '已完成',
  failed: '失败',
};

export default function TransferPanel({ tasks }: { tasks: UploadTask[] }) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (!tasks.length) setOpen(false); }, [tasks.length]);
  if (!tasks.length) return null;

  const remaining = tasks.filter(task => task.status !== 'completed' && task.status !== 'failed').length;
  const allDone = tasks.every(task => task.status === 'completed');

  return (
    <aside className="fixed bottom-5 right-5 z-40 max-w-[calc(100vw-2.5rem)]">
      {open && (
        <section aria-labelledby="transfer-title" className="mb-3 w-96 max-w-full rounded-lg border border-zinc-200 bg-white shadow-xl">
          <header className="flex items-center justify-between border-b border-zinc-100 px-4 py-3">
            <h2 id="transfer-title" className="text-sm font-semibold">传输任务</h2>
            <button type="button" aria-label="收起传输任务" onClick={() => setOpen(false)} className="rounded p-1 text-zinc-500 hover:bg-zinc-100">
              <ChevronDown className="h-4 w-4" />
            </button>
          </header>
          <ul className="max-h-[55vh] divide-y divide-zinc-100 overflow-y-auto">
            {tasks.map(task => (
              <li key={task.id} className="grid grid-cols-[minmax(0,1fr)_auto_4rem] items-center gap-3 px-4 py-3 text-xs hover:bg-zinc-50">
                <span className="truncate font-medium" title={task.name}>{task.name}</span>
                <span className="whitespace-nowrap text-right tabular-nums text-zinc-500">{formatSize(task.size)}</span>
                <span className={`text-right tabular-nums ${task.status === 'failed' ? 'text-red-600' : 'text-zinc-500'}`} title={task.message}>
                  {task.status === 'uploading' && task.progress !== undefined
                    ? <span role="progressbar" aria-label={`上传 ${task.name}`} aria-valuenow={task.progress}>{task.progress}%</span>
                    : labels[task.status]}
                  {task.message && <span className="sr-only">，{task.message}</span>}
                </span>
              </li>
            ))}
          </ul>
          <p className="border-t border-zinc-100 px-4 py-2 text-[11px] text-zinc-500">刷新或关闭页面会中断上传。</p>
        </section>
      )}
      <button type="button" aria-label="查看传输任务" aria-expanded={open} onClick={() => setOpen(value => !value)}
        className="ml-auto flex items-center gap-2 rounded-full border border-zinc-200 bg-white px-4 py-3 text-xs font-medium shadow-lg hover:bg-zinc-50">
        {remaining ? <Upload className="h-4 w-4" /> : allDone ? <Check className="h-4 w-4 text-emerald-600" /> : <X className="h-4 w-4 text-zinc-500" />}
        {remaining ? `上传中（${remaining}）` : allDone ? '上传完成' : '传输任务'}
      </button>
    </aside>
  );
}
