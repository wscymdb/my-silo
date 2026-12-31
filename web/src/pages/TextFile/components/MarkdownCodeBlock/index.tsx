import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';
import { writeClipboard } from '../../../../lib/clipboard';
import { useApp } from '../../../../providers/AppProvider';

export default function MarkdownCodeBlock({ children }: { children?: ReactNode }) {
  const { showToast } = useApp();
  const pre = useRef<HTMLPreElement>(null);
  const resetTimer = useRef<number>();
  const [copied, setCopied] = useState(false);

  useEffect(() => () => window.clearTimeout(resetTimer.current), []);

  const copy = async () => {
    const text = pre.current?.textContent;
    if (!text) return;

    try {
      await writeClipboard(text);
      if (!pre.current) return;
      setCopied(true);
      showToast('已复制内容');
      window.clearTimeout(resetTimer.current);
      resetTimer.current = window.setTimeout(() => setCopied(false), 1500);
    } catch {
      showToast('复制失败，请手动复制代码');
    }
  };

  const Icon = copied ? Check : Copy;
  return (
    <div className="markdown-code-block group relative">
      <pre ref={pre}>{children}</pre>
      <button
        type="button"
        aria-label="复制代码"
        title={copied ? '已复制内容' : '复制代码'}
        onClick={() => void copy()}
        className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-md border border-zinc-200 bg-white text-zinc-600 transition-opacity hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-500 [@media(hover:hover)]:opacity-0 group-hover:opacity-100 group-focus-within:opacity-100"
      >
        <Icon className="h-4 w-4" aria-hidden="true" />
      </button>
    </div>
  );
}
