export function formatSize(bytes: number) {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const unit = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
  const size = Number((bytes / 1024 ** unit).toFixed(1));
  return `${size} ${units[unit]}`;
}
