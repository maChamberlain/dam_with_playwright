import type { Item, Selection } from './selection.ts'

type Props = { label: string; items: Item[]; selection: Selection }

/** A checkbox that selects one item or several. It is half ticked when only some are selected. */
function SelectBox({ label, items, selection }: Props) {
  const count = items.filter((item) => selection.has(item.path)).length
  const all = count === items.length
  return (
    <input
      type="checkbox"
      aria-label={label}
      checked={all}
      disabled={selection.deleting}
      ref={(box) => {
        if (box) box.indeterminate = count > 0 && !all
      }}
      onChange={() => selection.set(items, !all)}
    />
  )
}

export default SelectBox
