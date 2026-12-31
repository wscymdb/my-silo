import { useEffect, useId, useRef, useState } from 'react';
import { ChevronRight, File, FileAudio, FileImage, FileText, FileVideo, Folder } from 'lucide-react';
import { useApp } from '../../../../providers/AppProvider';

interface FolderEntry {
  id: string;
  name: string;
}

interface DirectoryEntry extends FolderEntry {
  is_dir: boolean;
  mime_type: string;
}

function getFileIcon({ name, mime_type }: DirectoryEntry) {
  if (mime_type.startsWith('image/')) return FileImage;
  if (mime_type.startsWith('audio/')) return FileAudio;
  if (mime_type.startsWith('video/')) return FileVideo;
  if (mime_type.startsWith('text/') || /\.(md|txt)$/i.test(name)) return FileText;
  return File;
}

interface MoveDialogProps {
  items: Array<FolderEntry & { is_dir: boolean }>;
  sourceFolder: string;
  onClose: () => void;
  onMoved: () => void;
}

export default function MoveDialog({ items, sourceFolder, onClose, onMoved }: MoveDialogProps) {
  const { token, setToken } = useApp();
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const submitting = useRef(false);
  const [folderId, setFolderId] = useState('');
  const [path, setPath] = useState<FolderEntry[]>([]);
  const [entries, setEntries] = useState<DirectoryEntry[]>([]);
  const [loadedFolder, setLoadedFolder] = useState<string | null>(null);
  const [loadError, setLoadError] = useState('');
  const [moveError, setMoveError] = useState('');
  const [moving, setMoving] = useState(false);
  const blockedFolders = new Set(items.filter(item => item.is_dir).map(item => item.id));
  const blockedTarget = path.some(folder => blockedFolders.has(folder.id));
  const canMove = loadedFolder === folderId && folderId !== sourceFolder && !blockedTarget && !moving;

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    cancelRef.current?.focus();
    return () => dialog?.close();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    setLoadError('');
    fetch(`/api/items?parent_id=${encodeURIComponent(folderId)}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: controller.signal,
      cache: 'no-store',
    }).then(async response => {
      if (controller.signal.aborted) return;
      if (response.status === 401) { setToken(''); return; }
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) throw new Error(data.error || '读取目录失败');
      setPath(data.breadcrumbs);
      setEntries(data.items);
      setLoadedFolder(folderId);
    }).catch(error => {
      if (!controller.signal.aborted) setLoadError(error instanceof Error ? error.message : '读取目录失败');
    });
    return () => controller.abort();
  }, [folderId, token, setToken]);

  const browse = (id: string, nextPath: FolderEntry[]) => {
    if (submitting.current || id === folderId) return;
    setPath(nextPath);
    setLoadedFolder(null);
    setLoadError('');
    setMoveError('');
    setFolderId(id);
  };

  const move = async () => {
    if (!canMove || submitting.current) return;
    submitting.current = true;
    setMoving(true);
    setMoveError('');
    try {
      const response = await fetch('/api/items/move', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: items.map(item => item.id), parent_id: folderId }),
      });
      if (response.status === 401) { setToken(''); return; }
      if (!response.ok) {
        const data = await response.json().catch(() => null);
        throw new Error(data?.error || '移动失败，请重试');
      }
      onMoved();
    } catch (error) {
      setMoveError(error instanceof Error ? error.message : '移动失败，请重试');
    } finally {
      submitting.current = false;
      setMoving(false);
    }
  };

  return (
    <dialog ref={dialogRef} aria-labelledby={titleId}
      onClick={event => event.stopPropagation()}
      onCancel={event => {
        event.preventDefault();
        if (!submitting.current) onClose();
      }}
      className="m-auto w-[calc(100%_-_2rem)] max-w-md rounded-lg border border-zinc-200 bg-white p-5 text-zinc-950 shadow-lg backdrop:bg-black/50"
    >
      <h2 id={titleId} className="text-sm font-semibold">移动到…</h2>
      <p className="mt-1 truncate text-xs text-zinc-500" title={items.length === 1 ? items[0].name : undefined}>
        {items.length === 1 ? items[0].name : `已选 ${items.length} 项`}
      </p>
      <nav aria-label="目标目录" className="mt-4 flex flex-wrap items-center gap-1 text-xs text-zinc-600">
        <button type="button" disabled={moving || folderId === ''} onClick={() => browse('', [])}
          aria-current={folderId === '' ? 'location' : undefined}
          className="rounded px-1.5 py-1 enabled:hover:bg-zinc-100 aria-[current=location]:font-semibold">
          全部文件
        </button>
        {path.map((folder, index) => (
          <div key={folder.id} className="flex min-w-0 items-center gap-1">
            <ChevronRight className="h-3 w-3 shrink-0" aria-hidden="true" />
            <button type="button" disabled={moving || folder.id === folderId} onClick={() => browse(folder.id, path.slice(0, index + 1))}
              aria-current={folder.id === folderId ? 'location' : undefined}
              title={folder.name}
              className="truncate rounded px-1.5 py-1 enabled:hover:bg-zinc-100 aria-[current=location]:font-semibold">
              {folder.name}
            </button>
          </div>
        ))}
      </nav>
      <div className="mt-2 h-48 overflow-y-auto rounded-md border border-zinc-200 p-1 text-xs">
        {loadError ? <p role="alert" className="p-3 text-red-600">{loadError}</p>
          : loadedFolder !== folderId ? <p role="status" className="p-3 text-zinc-500">正在读取目录…</p>
          : !entries.length ? <p className="p-3 text-zinc-500">此目录为空</p>
          : <ul>
            {entries.map(entry => {
              const rowClass = 'flex w-full items-center gap-2 rounded px-2 py-2 text-left';
              const Icon = entry.is_dir ? Folder : getFileIcon(entry);
              const isMovingFolder = entry.is_dir && blockedFolders.has(entry.id);
              const label = <>
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate" title={entry.name}>{entry.name}</span>
              </>;

              return (
                <li key={entry.id}>
                  {entry.is_dir ? (
                    <button type="button" disabled={moving || isMovingFolder} onClick={() => browse(entry.id, [...path, entry])}
                      className={`${rowClass} enabled:hover:bg-zinc-100 disabled:text-zinc-400`}>
                      {label}
                      {isMovingFolder ? <span className="shrink-0 text-zinc-500">待移动</span>
                        : <ChevronRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                    </button>
                  ) : <div className={`${rowClass} text-zinc-500`}>{label}</div>}
                </li>
              );
            })}
          </ul>}
      </div>
      {moveError && <p role="alert" className="mt-2 text-xs text-red-600">{moveError}</p>}
      {!moveError && loadedFolder === folderId && (blockedTarget || folderId === sourceFolder) && (
        <p className="mt-2 text-xs text-zinc-500">{blockedTarget ? '待移动的文件夹及其子目录无法作为目标' : '此处是项目当前所在的目录'}</p>
      )}
      <div className="mt-4 flex justify-end gap-2">
        <button ref={cancelRef} type="button" disabled={moving} onClick={onClose}
          className="h-8 rounded-md border border-zinc-200 px-3 text-xs hover:bg-zinc-100 disabled:opacity-40">取消</button>
        <button type="button" disabled={!canMove} onClick={() => void move()}
          className="h-8 rounded-md bg-zinc-900 px-3 text-xs font-medium text-white hover:bg-zinc-800 disabled:opacity-40">
          {moving ? '移动中…' : '移动到这里'}
        </button>
      </div>
    </dialog>
  );
}
