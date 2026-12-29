import { expect, owner, test } from '../test.ts'
import { attach, createFolder, listed, newAccount, newFolder, password, protect, saveMetadata, uploaded } from './client.ts'

test('a file says who uploaded it and who changed it last', async ({ request, visitor }) => {
  const folder = await newFolder(request)
  await createFolder(request, folder, 'inner')
  const { name } = await newAccount(request)
  const person = await visitor({ name, password })
  const path = `${folder}/a.txt`
  const file = await uploaded(request, folder, 'a.txt')
  expect(file).toMatchObject({ uploadedBy: owner.name, changedBy: owner.name })
  let before = file.changed!
  const move = (from: string, to: string) =>
    ({ params: { path: from }, data: { folder: to, name: 'a.txt' } })

  // Each of them counts. The owner changes something in between, so that the name has to change back.
  for (const [what, change] of Object.entries({
    describe: () => saveMetadata(person, path, '{"title":"x"}'),
    attach: () => attach(person, path, 'a.md', 'x'),
    detach: () => person.delete('/api/assets/attachments', { params: { path, name: 'a.md' } }),
    protect: () => protect(person, 'file', path),
    free: () => protect(person, 'file', path, false),
    replace: () =>
      person.put('/api/assets/content', {
        params: { path },
        multipart: { file: { name: 'x', mimeType: 'text/plain', buffer: Buffer.from('new') } },
      }),
    move: async () => {
      await person.post('/api/assets/move', move(path, `${folder}/inner`))
      return person.post('/api/assets/move', move(`${folder}/inner/a.txt`, folder))
    },
  })) {
    await test.step(what, async () => {
      expect((await change()).ok()).toBe(true)
      const [now] = (await listed(request, folder)).items
      expect(now).toMatchObject({ uploadedBy: owner.name, changedBy: name })
      expect(Date.parse(now.changed!)).toBeGreaterThanOrEqual(Date.parse(before))
      before = now.changed!
      if (what === 'protect') return
      await saveMetadata(request, path, '{"title":"y"}')
      expect((await listed(request, folder)).items[0].changedBy).toBe(owner.name)
    })
  }

  // The name stays after the account has gone.
  await saveMetadata(person, path, '{"title":"z"}')
  const accounts: { id: string; name: string }[] = await (await request.get('/api/accounts')).json()
  await request.delete(`/api/accounts/${accounts.find((each) => each.name === name)!.id}`)
  expect((await listed(request, folder)).items[0].changedBy).toBe(name)
})
