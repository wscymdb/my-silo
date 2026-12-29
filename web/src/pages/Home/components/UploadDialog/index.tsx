import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useApp } from '../../../../providers/AppProvider';
import { useUploads } from '../../../../providers/UploadProvider';
import FileUploadField from '../FileUploadField';

interface Directory { id: string; name: string }
interface UploadDialogProps {
  initialFolder: string;
  initialPath: Directory[];
  initialFiles: File[];
  onClose: () => void;
  onDirectoryCreated: () => void;
}

const normalizeDirectory = (value: string) => {
  const trimmed = value.trim().replace(/^\/+|\/+$/g, '');
  return trimmed ? `${trimmed}/` : '/';
};

export default function UploadDialog({ initialFolder, initialPath, initialFiles, onClose, onDirectoryCreated }: UploadDialogProps) {
  const { token, setToken } = useApp();
  const { startUpload } = useUploads();
  const initialDirectory = initialPath.map(directory => directory.name).join('/');
  const [directory, setDirectory] = useState(initialDirectory ? `${initialDirectory}/` : '/');
  const [files, setFiles] = useState(initialFiles);
  const [maxSizeMB, setMaxSizeMB] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [directoryError, setDirectoryError] = useState('');
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.focus();
    return () => previous?.focus();
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/settings', { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal })
      .then(async response => {
        if (response.status === 401) { setToken(''); return; }
        const data = await response.json();
        if (!response.ok || typeof data.settings?.max_size_mb !== 'number' || data.settings.max_size_mb <= 0) throw new Error('获取上传限制失败，请关闭后重试');
        if (!controller.signal.aborted) setMaxSizeMB(data.settings.max_size_mb);
      }).catch(cause => { if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : '获取上传限制失败'); });
    return () => controller.abort();
  }, [token, setToken]);

  const request = async (url: string, options: RequestInit = {}) => {
    const response = await fetch(url, { ...options, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
    if (response.status === 401) { setToken(''); throw new Error('登录已失效'); }
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || '读取上传目录失败');
    return data;
  };
  const validateDirectory = (value: string) => {
    const parts = normalizeDirectory(value).slice(0, -1).split('/').filter(Boolean);
    return parts.some(part => part !== part.trim() || part === '.' || part === '..' || /[\\:*?"<>|]/.test(part))
      ? '请输入有效目录路径，使用 / 分隔目录'
      : '';
  };
  const submit = async () => {
    if (!files.length || maxSizeMB === null || submitting.current) return;
    if (files.some(file => file.size > maxSizeMB * 1024 * 1024)) { setError(`单文件不能超过 ${maxSizeMB} MB`); return; }
    const normalizedDirectory = normalizeDirectory(directory);
    setDirectory(normalizedDirectory);
    const validationError = validateDirectory(normalizedDirectory);
    setDirectoryError(validationError);
    if (validationError) return;
    const parts = normalizedDirectory.slice(0, -1).split('/').filter(Boolean);
    submitting.current = true; setBusy(true); setError('');
    try {
      let folderId = '';
      if (parts.join('/') === initialDirectory) {
        folderId = initialFolder;
        await request(`/api/items?parent_id=${encodeURIComponent(folderId)}`);
      } else {
        for (const name of parts) {
          const data = await request(`/api/items?parent_id=${encodeURIComponent(folderId)}`);
          const matches = (data.items as { id: string; name: string; is_dir: boolean }[]).filter(item => item.name === name && item.is_dir);
          if (matches.length > 1) throw new Error(`存在多个同名目录“${name}”，请从文件库进入目标目录后上传`);
          if (matches.length) folderId = matches[0].id;
          else {
            const created = await request('/api/items/folder', { method: 'POST', body: JSON.stringify({ parent_id: folderId, name }) });
            folderId = created.id;
            onDirectoryCreated();
          }
        }
      }
      startUpload(files, folderId);
      onClose();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '准备上传失败');
      setBusy(false); submitting.current = false;
    }
  };

  return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    onClick={event => event.stopPropagation()} onDragOver={event => event.stopPropagation()} onDrop={event => { event.preventDefault(); event.stopPropagation(); }}>
    <div ref={dialog} role="dialog" aria-modal="true" aria-labelledby="upload-title" tabIndex={-1}
      className="w-full max-w-md rounded-xl border border-zinc-200 bg-white shadow-xl outline-none"
      onKeyDown={event => {
        if (event.key === 'Escape' && !busy) onClose();
        if (event.key === 'Tab') {
          const controls = [...event.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), input:not(:disabled):not([type=file])')];
          const first = controls[0], last = controls[controls.length - 1];
          if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog.current)) { event.preventDefault(); last?.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
        }
      }}>
      <header className="flex items-center justify-between px-5 pt-5"><h2 id="upload-title" className="text-sm font-semibold">上传文件</h2>
        <button type="button" aria-label="关闭上传表单" disabled={busy} onClick={onClose} className="rounded p-1 text-zinc-400 hover:bg-zinc-100"><X className="h-4 w-4" /></button>
      </header>
      <form className="space-y-5 p-5" onSubmit={event => { event.preventDefault(); void submit(); }}>
        <div className="space-y-2">
          <label htmlFor="upload-directory" className="block text-xs font-medium">上传目录</label>
          <input id="upload-directory" value={directory} disabled={busy} onChange={event => { setDirectory(event.target.value); setDirectoryError(''); }} onBlur={event => {
            const normalized = normalizeDirectory(event.target.value);
            setDirectory(normalized);
            setDirectoryError(validateDirectory(normalized));
          }} placeholder="/" aria-invalid={!!directoryError} aria-describedby={directoryError ? 'upload-directory-error' : undefined}
            className={`w-full rounded-md border px-3 py-2 text-xs outline-none focus:border-zinc-500 ${directoryError ? 'border-red-400 text-red-700 focus:border-red-500' : 'border-zinc-200'}`} />
          {directoryError && <p id="upload-directory-error" role="alert" className="text-[11px] text-red-600">{directoryError}</p>}
        </div>
        <FileUploadField
          label="上传文件"
          files={files}
          onChange={setFiles}
          disabled={busy}
          maxSizeMB={maxSizeMB}
        />
        {error && <p role="alert" className="text-xs text-red-600">{error}</p>}
        <footer className="flex justify-end gap-2">
          <button type="button" disabled={busy} onClick={onClose} className="rounded-md border border-zinc-200 px-3 py-2 text-xs">取消</button>
          <button type="submit" disabled={!files.length || maxSizeMB === null || busy} className="rounded-md bg-zinc-900 px-3 py-2 text-xs text-white disabled:opacity-40">{busy ? '准备中…' : '开始上传'}</button>
        </footer>
      </form>
    </div>
  </div>;
}
