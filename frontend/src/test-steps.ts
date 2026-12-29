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
