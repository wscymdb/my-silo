import { useEffect, useId, useRef, useState } from 'react';
import { Download, X } from 'lucide-react';

interface AudioPreviewProps {
  item: { id: string; name: string };
  onClose: () => void;
}

export default function AudioPreview({ item, onClose }: AudioPreviewProps) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const dialog = dialogRef.current;
    const audio = audioRef.current;
    dialog?.showModal();
    return () => {
      audio?.pause();
      dialog?.close();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
      className="m-auto w-[calc(100%_-_2rem)] max-w-md rounded-xl border border-zinc-200 bg-white p-0 text-zinc-950 shadow-xl backdrop:bg-black/50"
    >
      <div className="space-y-4 p-5">
        <header className="flex items-center gap-2">
          <h2 id={titleId} title={item.name} className="min-w-0 flex-1 truncate text-sm font-semibold">{item.name}</h2>
          <a href={`/d/${item.id}`} download title="下载音频" aria-label="下载音频" className="shrink-0 rounded-md p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900">
            <Download className="h-4 w-4" />
          </a>
          <button type="button" autoFocus onClick={onClose} aria-label="关闭音频预览" className="shrink-0 rounded-md p-2 text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900">
            <X className="h-4 w-4" />
          </button>
        </header>
        {failed ? (
          <p role="alert" className="text-sm text-zinc-600">
            无法播放此音频。可以<a href={`/d/${item.id}`} download className="underline underline-offset-2">下载后播放</a>。
          </p>
        ) : (
          <audio ref={audioRef} src={`/f/${item.id}`} controls preload="metadata" aria-labelledby={titleId} onError={() => setFailed(true)} className="w-full" />
        )}
      </div>
    </dialog>
  );
}
