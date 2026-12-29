import { fireEvent, screen } from '@testing-library/react'

/** Opens what belongs to the open folder: its protection, permissions, attachments, name and place. */
export async function openSettings() {
  fireEvent.click(await screen.findByRole('button', { name: 'Folder settings', expanded: false }))
}

/** Opens the form for a new folder, unless it is open. */
export function openNewFolder() {
  const button = screen.getByRole('button', { name: 'New folder' })
  if (button.getAttribute('aria-expanded') === 'false') fireEvent.click(button)
}

/** Shows one of the tabs in the details of a file. */
export function openTab(name: 'Info' | 'Attachments' | 'Access') {
  fireEvent.click(screen.getByRole('tab', { name }))
}

/** Opens the dialog that renames or moves the open file. The button in it has the same name. */
export function openMove() {
  fireEvent.click(screen.getByRole('button', { name: 'Rename or move file' }))
}

/** Opens the dialog that replaces the contents of the open file. The button in it has the same name. */
export function openReplace() {
  fireEvent.click(screen.getByRole('button', { name: 'Replace contents' }))
}
