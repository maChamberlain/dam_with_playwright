/** The folder that holds the file or folder at this path. */
export function parentOf(path: string) {
  return path.slice(0, path.lastIndexOf('/')) || '/'
}
