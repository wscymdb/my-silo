import { useEffect, useId, useRef } from 'react';

interface DeleteConfirmationProps {
  description: string;
  onCancel: () => void;
  onConfirm: () => void;
}

export default function DeleteConfirmation({ description, onCancel, onConfirm }: DeleteConfirmationProps) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    cancelRef.current?.focus();
    return () => dialog?.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      role="alertdialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-description`}
      onCancel={event => {
        event.preventDefault();
        onCancel();
      }}
      className="m-auto w-[calc(100%_-_2rem)] max-w-md rounded-lg border border-zinc-200 bg-white p-6 text-zinc-950 shadow-lg backdrop:bg-black/50"
    >
      <h2 id={`${id}-title`} className="text-base font-semibold">确认删除</h2>
      <p id={`${id}-description`} className="mt-2 break-words text-sm text-zinc-500">{description}</p>
      <div className="mt-6 flex justify-end gap-2">
        <button ref={cancelRef} type="button" onClick={onCancel}
          className="h-9 rounded-md border border-zinc-200 px-4 text-sm font-medium hover:bg-zinc-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400">
          取消
        </button>
        <button type="button" onClick={onConfirm}
          className="h-9 rounded-md bg-red-600 px-4 text-sm font-medium text-white hover:bg-red-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400">
          删除
        </button>
      </div>
    </dialog>
  );
}
