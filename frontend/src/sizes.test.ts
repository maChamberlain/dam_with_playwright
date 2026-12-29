import { expect, test } from 'vitest'
import { readableSize } from './sizes.ts'

const KB = 1024
const MB = 1024 * KB

test.each([
  [0, '0 B'],
  [KB - 1, '1023 B'],
  [KB, '1 KB'],
  [MB - KB, '1023 KB'],
  [MB - 1, '1.0 MB'],
  [MB, '1.0 MB'],
  [2.5 * MB, '2.5 MB'],
])('shows %i bytes as %s', (bytes, shown) => {
  expect(readableSize(bytes)).toBe(shown)
})
