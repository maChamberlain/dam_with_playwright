/** Whether something is in this folder, at any depth. */
export const isInside = (path: string, folder: string) => path.startsWith(folder === '/' ? '/' : `${folder}/`)

/** The folder that holds the file or folder at this path. */
export function parentOf(path: string) {
  return path.slice(0, path.lastIndexOf('/')) || '/'
}
