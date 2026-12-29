import { useId, useRef } from 'react';
import { Upload } from 'lucide-react';
import { formatSize } from '../../../../lib/formatSize';

interface FileUploadFieldProps {
  label: string;
  files: File[];
  onChange: (files: File[]) => void;
  maxSizeMB: number | null;
  disabled?: boolean;
}

export default function FileUploadField({ label, files, onChange, maxSizeMB, disabled }: FileUploadFieldProps) {
  const id = useId();
  const input = useRef<HTMLInputElement>(null);

  const addFiles = (selected: FileList | null) => {
    if (!disabled && selected?.length) onChange([...files, ...Array.from(selected)]);
  };

  return (
    <div className="space-y-2">
      <span id={id} className="block text-xs font-medium">{label}</span>
      <input
        ref={input}
        type="file"
        multiple
        className="hidden"
        disabled={disabled}
        onChange={event => {
          addFiles(event.currentTarget.files);
          event.currentTarget.value = '';
        }}
      />
      <button
        type="button"
        aria-labelledby={id}
        aria-describedby={`${id}-prompt`}
        disabled={disabled}
        onClick={() => input.current?.click()}
        onDragOver={event => {
          event.preventDefault();
          event.stopPropagation();
        }}
        onDrop={event => {
          event.preventDefault();
          event.stopPropagation();
          addFiles(event.dataTransfer.files);
        }}
        className="flex w-full flex-col items-center gap-2 rounded-lg border border-dashed border-zinc-300 bg-zinc-50 px-4 py-7 text-xs hover:bg-zinc-100"
      >
        <Upload className="h-6 w-6 text-zinc-400" aria-hidden="true" />
        <span id={`${id}-prompt`}>
          点击或拖拽上传{maxSizeMB !== null && `，单文件最大 ${maxSizeMB} MB`}
        </span>
      </button>
      {files.length > 0 && (
        <ul className="max-h-36 divide-y divide-zinc-100 overflow-y-auto text-[11px] text-zinc-500">
          {files.map((file, index) => (
            <li key={index} className="flex items-center gap-3 rounded-md px-1 py-1 transition-colors hover:bg-zinc-100 focus-within:bg-zinc-100">
              <span className="min-w-0 flex-1 truncate" title={file.name}>{file.name}</span>
              <span className="shrink-0 tabular-nums">{formatSize(file.size)}</span>
              <button
                type="button"
                aria-label={`移除 ${file.name}`}
                disabled={disabled}
                onClick={() => onChange(files.filter((_, fileIndex) => fileIndex !== index))}
                className="shrink-0 rounded px-1 py-1 hover:text-red-600 disabled:opacity-40"
              >
                移除
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
