import { render, screen } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { setupServer } from 'msw/node'
import { afterAll, beforeAll, expect, test } from 'vitest'
import App from './App.tsx'

const server = setupServer(
  http.get('*/api/status', () => HttpResponse.json({ repository: 'Test Repository' })),
  http.get('*/api/session', () =>
    HttpResponse.json({ setUp: true, account: { id: '1', name: 'Olive', role: 'owner' } }),
  ),
  http.get('*/api/folders', () => HttpResponse.json([])),
  http.get('*/api/folders/protection', () => HttpResponse.json({ protectedBy: null })),
  http.get('*/api/folders/attachments', () => HttpResponse.json([])),
)
beforeAll(() => server.listen({ onUnhandledFrame: 'error' }))
afterAll(() => server.close())

test('shows the title and the connected repository', async () => {
  render(<App />)

  expect(screen.getByRole('heading', { name: 'Digital Assets' })).toBeInTheDocument()
  expect(await screen.findByText('Connected to Test Repository')).toBeInTheDocument()
})
