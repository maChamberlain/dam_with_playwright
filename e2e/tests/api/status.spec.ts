import { expect, test } from '@playwright/test'

test('reports the embedded repository', async ({ request }) => {
  const response = await request.get('/api/status')

  expect(response.status()).toBe(200)
  expect(await response.json()).toEqual({ repository: 'Apache Jackrabbit Oak' })
})
