import { useState } from 'react'

export type View = 'list' | 'grid'

const KEY = 'file-view'

/** How the files are shown. This browser remembers it, unless it is set to keep nothing. */
export function useView() {
  const [view, setView] = useState<View>(() => {
    try {
      return localStorage.getItem(KEY) === 'grid' ? 'grid' : 'list'
    } catch {
      return 'list'
    }
  })

  function choose(next: View) {
    setView(next)
    try {
      localStorage.setItem(KEY, next)
    } catch {
      // Then it only lasts until the page is closed.
    }
  }

  return [view, choose] as const
}
