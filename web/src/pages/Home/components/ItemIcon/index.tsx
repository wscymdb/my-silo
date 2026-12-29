import { File, Folder, Play } from 'lucide-react';

interface ItemIconProps {
  item: { id: string; name: string; is_dir: boolean; mime_type: string };
  playable: boolean;
  view: 'list' | 'grid';
  onPreview: () => void;
}

export default function ItemIcon({ item, playable, view, onPreview }: ItemIconProps) {
  const isImage = !item.is_dir && item.mime_type.startsWith('image/');
  const Icon = item.is_dir ? Folder : playable ? Play : File;
  const slot = view === 'list' ? 'h-7 w-7' : 'h-14 w-14';
  const iconSize = view === 'list' ? 'h-4 w-4' : 'h-8 w-8';
  const icon = <Icon className={iconSize} aria-hidden="true" />;
  const slotClass = `inline-flex shrink-0 items-center justify-center rounded-md text-zinc-500 ${slot}`;

  if (item.is_dir || (!isImage && !playable)) return <span className={slotClass}>{icon}</span>;

  return (
    <button
      type="button"
      aria-label={isImage ? `预览图片 ${item.name}` : `播放 ${item.name}`}
      title={isImage ? '预览图片' : '播放'}
      onClick={event => {
        event.stopPropagation();
        onPreview();
      }}
      className={`${slotClass} overflow-hidden transition-colors hover:bg-zinc-100 hover:text-zinc-900 focus-visible:bg-zinc-100 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-zinc-900`}
    >
      {isImage ? <img src={`/f/${item.id}`} alt="" loading="lazy" className="h-[calc(100%-4px)] w-[calc(100%-4px)] rounded object-cover" /> : icon}
    </button>
  );
}
