import { isInside } from './paths.ts'
import type { Item, Selection } from './selection.ts'

type Props = { label: string; items: Item[]; selection: Selection; covered?: boolean }

/**
 * A checkbox that selects one item or several. It is half ticked when only some are selected, or only folders
 * in them. When covered, the folder they are in is selected, and they go with it.
 */
function SelectBox({ label, items, selection, covered = false }: Props) {
  const count = items.filter((item) => selection.has(item.path)).length
  const all = covered || count === items.length
  const some =
    count > 0 ||
    items.some(
      ({ kind, path }) =>
        kind === 'folder' && selection.items.some((item) => item.kind === 'folder' && isInside(item.path, path)),
    )
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={all}
      disabled={covered || selection.deleting}
      ref={(box) => {
        if (box) box.indeterminate = some && !all
      }}
      onChange={() => selection.set(items, !all)}
    />
  )
}

export default SelectBox
