import { expect, it } from 'vitest'
import { ElmLink } from '../src/core/elm'
import type { Transport } from '../src/core/transport'

it('a late answer after a timeout does not shift the answers that follow', async () => {
  // Given

  const t: Transport = {
    kind: 'sim', label: 'test', onData: () => {}, onClose: () => {}, open: async () => {}, close: async () => {},
    write: async (text: string) => {
      const cmd = text.trim()
      if (cmd === '010C') setTimeout(() => t.onData('410C0C80\r\r>'), 60)
      else if (cmd === '') setTimeout(() => t.onData('STOPPED\r\r>'), 50)
      else setTimeout(() => t.onData('410D32\r\r>'), 80)
    },
  }
  const link = new ElmLink(t)
  // When
  const late = link.send('010C', 40)
  const next = link.send('010D', 1000)
  // Then
  await expect(late).rejects.toMatchObject({ code: 'timeout' })
  await expect(next).resolves.toEqual(['410D32'])
})
