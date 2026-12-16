import { expect, test } from 'claude-code/testing'

import { args, engine, start } from './testkit'

test('command: /router is registered at session start', async ($, on) => {
  const rig = engine(on)
  await start($)

  expect(rig.registered).toEqual(['router'])
})

test('command: a failing registration never breaks session start', async ($, on) => {
  engine(on, { registerThrows: true })

  await start($)
})

test('command: /router is hidden from the menu', async ($, on) => {
  engine(on)
  await start($)

  const d = await $.command.describe({ command: 'router', description: 'x', isHidden: false } as never)

  expect(d.isHidden).toBe(true)
})

test('command: /router off passes spawns through untouched, on turns it back', async ($, on) => {
  const rig = engine(on)
  await start($)

  const off = await $.command.run({ command: 'router', args: 'off' })
  expect(off.text).toMatch(/off/i)
  expect(rig.enabled()).toBe(false)

  await $.agent.spawn(args('Explore'))
  expect(rig.seen[0].model).toBe(undefined)
  expect(rig.decisions().length).toBe(0)
  expect(rig.toasts.length).toBe(0)

  const back = await $.command.run({ command: 'router', args: 'on' })
  expect(back.text).toMatch(/on/i)
  expect(rig.enabled()).toBe(true)

  await $.agent.spawn(args('Explore'))
  expect(rig.seen[1].model).toBe('haiku')
})

test('command: /router status shows state and the last decisions', async ($, on) => {
  engine(on)
  await start($)

  const empty = await $.command.run({ command: 'router', args: 'status' })
  expect(empty.text).toMatch(/\bon\b/)
  expect(empty.text).toMatch(/no helpers/i)

  await $.agent.spawn(args('Explore'))
  const after = await $.command.run({ command: 'router', args: '' })

  expect(after.text).toMatch(/Explore/)
  expect(after.text).toMatch(/haiku/)
})

test('command: unknown argument gets usage and changes nothing', async ($, on) => {
  const rig = engine(on)
  await start($)

  const r = await $.command.run({ command: 'router', args: 'banana' })

  expect(r.text).toMatch(/usage/i)
  expect(rig.enabled()).toBe(undefined)
})
