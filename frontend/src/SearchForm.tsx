import { useState, type SubmitEvent } from 'react'

type Props = {
  searched?: string
  onSearch: (text: string) => void
  /** Only while there are results to leave. */
  onClear?: () => void
}

function SearchForm({ searched = '', onSearch, onClear }: Props) {
  const [text, setText] = useState(searched)

  function submit(event: SubmitEvent) {
    event.preventDefault()
    if (text.trim()) onSearch(text.trim())
  }

  return (
    <form role="search" onSubmit={submit}>
      <h2 className="unseen">Search</h2>
      <label>
        <span className="unseen">Search all files</span>
        <input
          type="search"
          placeholder="Search all files"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <button type="submit">Search</button>
      {onClear && (
        <button type="button" onClick={onClear}>
          Clear search
        </button>
      )}
    </form>
  )
}

export default SearchForm
