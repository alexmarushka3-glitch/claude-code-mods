// Two mods can draw in the AbovePrompt slot (e.g. `manifest`). The tracker must keep
// whatever sits beneath it in the chain, not replace it. Loose types on purpose.
import { expect, test } from 'claude-code/testing'

const BAND = {
  plugin: 'tracker',
  component: 'AbovePrompt',
  surface: 'terminal',
  props: { hasSurvey: false, isWorking: true, maxRows: 10, bodyColumns: 80, scroll: { offset: 0, bodyRows: 8 }, view: {} },
} as const

test('compose: tracker keeps another mod band beneath it', async ($, on) => {
  on('agent.list', () => ({
    value: [{ id: 'a', description: 'Find the setting', type: 'Explore', status: 'running' }],
  }))
  on('clock.now', () => ({ value: 5_000 }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  // stands for the other mod's band, which is lower in the chain
  on('ui.render', { component: 'AbovePrompt' }, () => ({
    type: 'Box',
    props: { flexDirection: 'column' },
    children: [{ type: 'Text', props: {}, children: ['OTHER BAND'] }],
  }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND })

  expect(await ui.find({ type: 'Text', text: /Explore: Find the setting · running/ })).toBeDefined()
  expect(await ui.find({ type: 'Text', text: /OTHER BAND/ })).toBeDefined()
  await ui.unmount()
})

test('compose: with no helpers the other band still shows', async ($, on) => {
  on('agent.list', () => ({ value: [] }))
  on('clock.now', () => ({ value: 5_000 }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('ui.render', { component: 'AbovePrompt' }, () => ({
    type: 'Box',
    props: { flexDirection: 'column' },
    children: [{ type: 'Text', props: {}, children: ['OTHER BAND'] }],
  }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const ui = await $.ui.mount({ ...BAND })

  expect(await ui.find({ type: 'Text', text: /OTHER BAND/ })).toBeDefined()
  await ui.unmount()
})
