export function readableSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`
  // Rounded first, as a file just under 1 MB would otherwise be 1024 KB.
  const kilobytes = Math.round(bytes / 1024)
  if (kilobytes < 1024) return `${kilobytes} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
