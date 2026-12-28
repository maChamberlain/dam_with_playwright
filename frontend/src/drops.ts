/** What was dropped. Each folder is a path relative to where it was dropped, with '' for there. */
export type Dropped = {
  /** Every folder, each one after the folder it is in. */
  folders: string[]
  files: { folder: string; file: File }[]
  /** Paths that could not be read, for example because the user may not open them. */
  unreadable: string[]
}

/** Reads the files and folders of a drop, with everything in the folders. */
export function readDrop(data: DataTransfer): Promise<Dropped> {
  // Taken before the first wait, as the browser empties the drop when its event is over.
  const entries = Array.from(data.items ?? [], (item) => item.webkitGetAsEntry()).filter((entry) => entry !== null)
  const plain = entries.length === 0 ? Array.from(data.files) : []
  return (async () => {
    const dropped: Dropped = { folders: [], files: plain.map((file) => ({ folder: '', file })), unreadable: [] }
    for (const entry of entries) await add(entry, '', dropped)
    return dropped
  })()
}

async function add(entry: FileSystemEntry, folder: string, dropped: Dropped) {
  const path = folder ? `${folder}/${entry.name}` : entry.name
  try {
    if (entry.isFile) {
      const file = await new Promise<File>((found, failed) => (entry as FileSystemFileEntry).file(found, failed))
      dropped.files.push({ folder, file })
      return
    }
    dropped.folders.push(path)
    for (const child of await childrenOf(entry as FileSystemDirectoryEntry)) await add(child, path, dropped)
  } catch {
    dropped.unreadable.push(path)
  }
}

async function childrenOf(folder: FileSystemDirectoryEntry) {
  const reader = folder.createReader()
  const children: FileSystemEntry[] = []
  for (;;) {
    // A browser gives at most 100 at a time, and none once it has given them all.
    const some = await new Promise<FileSystemEntry[]>((found, failed) => reader.readEntries(found, failed))
    if (some.length === 0) return children
    children.push(...some)
  }
}
