import DeleteButton from './DeleteButton.tsx'
import type { Item, Selection } from './selection.ts'

const MOST_NAMED = 10

/** Says how much is selected, and offers to delete it. */
function SelectionBar({ selection }: { selection: Selection }) {
  const { items, failures, deleting } = selection
  if (items.length === 0 && failures.length === 0) return null
  return (
    <section aria-label="Selection" className="selection">
      {items.length > 0 && (
        <>
          <span aria-live="polite">{items.length} selected</span>{' '}
          <DeleteButton label="Delete selected" question={question(items)} onDelete={selection.deleteAll} />{' '}
        </>
      )}
      <button type="button" disabled={deleting} onClick={selection.clear}>
        {items.length > 0 ? 'Clear selection' : 'Dismiss'}
      </button>
      {failures.length > 0 && (
        <div role="alert">
          <p>Could not delete:</p>
          <ul>
            {failures.map(({ path, reason }) => (
              <li key={path}>
                {path}: {reason}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  )
}

function question(items: Item[]) {
  const folders = items.filter((item) => item.kind === 'folder')
  const files = items.filter((item) => item.kind === 'file')
  const what = [
    folders.length === 1 && '1 folder with everything in it',
    folders.length > 1 && `${folders.length} folders with everything in them`,
    files.length === 1 && '1 file',
    files.length > 1 && `${files.length} files`,
  ].filter(Boolean)
  const paths = [...folders, ...files].map((item) => item.path)
  const named = paths.slice(0, MOST_NAMED)
  if (paths.length > MOST_NAMED) named.push(`and ${paths.length - MOST_NAMED} more`)
  return { title: `Move ${what.join(' and ')} to the trash?`, items: named, yes: 'Move to trash' }
}

export default SelectionBar
