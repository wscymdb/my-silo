import { useEffect, useRef, useState } from 'react';
import { Copy, Download, X } from 'lucide-react';

interface VideoPreviewProps {
  item: { id: string; name: string };
  onClose: () => void;
  onCopy: () => void;
}

export default function VideoPreview({ item, onClose, onCopy }: VideoPreviewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const closeRef = useRef(onClose);
  const [failed, setFailed] = useState(false);
  const [speed, setSpeed] = useState('1');
  closeRef.current = onClose;
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const video = videoRef.current;
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') closeRef.current(); };
    document.addEventListener('keydown', escape);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    video?.focus();
    return () => {
      document.removeEventListener('keydown', escape);
      document.body.style.overflow = overflow;
      if (video) { video.pause(); video.removeAttribute('src'); video.load(); }
      previousFocus?.focus();
    };
  }, []);

  return (
    <div role="dialog" aria-modal="true" aria-label={`播放 ${item.name}`}
      onKeyDown={event => {
        if (event.key !== 'Tab') return;
        const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button, a, select, video'));
        const first = controls[0];
        const last = controls[controls.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }}
      className="fixed inset-0 z-40 flex flex-col bg-black/90 p-4 sm:p-6" onClick={onClose}>
      <header className="mx-auto flex w-full max-w-5xl flex-wrap items-center gap-3 rounded-lg border border-white/10 bg-zinc-900 px-4 py-3 text-white"
        onClick={event => event.stopPropagation()}>
        <h2 className="min-w-0 flex-1 truncate text-sm font-medium">{item.name}</h2>
        <label className="flex items-center gap-1 text-xs text-zinc-300">倍速
          <select aria-label="播放速度" value={speed} onChange={event => {
            setSpeed(event.target.value);
            if (videoRef.current) videoRef.current.playbackRate = Number(event.target.value);
          }} className="rounded border border-zinc-600 bg-zinc-800 p-1 text-white">
            {['0.5', '0.75', '1', '1.25', '1.5', '2'].map(value => <option key={value} value={value}>{value}×</option>)}
          </select>
        </label>
        <button type="button" onClick={onCopy} title="复制直链" aria-label="复制视频直链" className="rounded p-2 hover:bg-white/10"><Copy className="h-4 w-4" /></button>
        <a href={`/d/${item.id}`} download title="下载视频" aria-label="下载视频" className="rounded p-2 hover:bg-white/10"><Download className="h-4 w-4" /></a>
        <button type="button" onClick={onClose} title="关闭 (Esc)" aria-label="关闭视频" className="rounded p-2 hover:bg-white/10"><X className="h-4 w-4" /></button>
      </header>
      <div className="mx-auto flex min-h-0 w-full max-w-5xl flex-1 items-center justify-center py-4" onClick={event => event.stopPropagation()}>
        {failed ? <div role="alert" className="text-center text-sm text-zinc-300">
          <p>视频暂时无法播放，可能是浏览器不支持此编码，或文件访问受限。</p>
          <a href={`/d/${item.id}`} download className="mt-3 inline-block text-white underline">下载后播放</a>
        </div> : <video ref={videoRef} src={`/f/${item.id}`} controls playsInline preload="metadata" tabIndex={0}
          onError={() => setFailed(true)} className="max-h-full w-full rounded-md bg-black" aria-label={item.name} />}
      </div>
      <p className="text-center text-[11px] text-zinc-400">按播放按钮开始 · 支持全屏 · Esc 或点击背景关闭</p>
    </div>
  );
}
