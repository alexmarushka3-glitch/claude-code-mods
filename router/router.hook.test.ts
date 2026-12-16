import { expect, test } from 'claude-code/testing'

import { args, engine, start } from './testkit'

test('hook: Explore under an opus parent reaches the engine as haiku', async ($, on) => {
  const rig = engine(on)
  await start($)

  const r = await $.agent.spawn(args('Explore'))

  expect(rig.seen.length).toBe(1)
  expect(rig.seen[0].model).toBe('haiku')
  expect(r.model).toBe('haiku')
})

test('hook: other types, explicit models and forks reach the engine unchanged', async ($, on) => {
  const rig = engine(on)
  await start($)

  await $.agent.spawn(args('general-purpose'))
  await $.agent.spawn(args('Explore', { model: 'sonnet' }))
  await $.agent.spawn(args('fork'))

  expect(rig.seen.map(s => s.model)).toEqual([undefined, 'sonnet', undefined])
})

test('hook: a haiku parent is not rewritten', async ($, on) => {
  const rig = engine(on)
  await start($)

  await $.agent.spawn(args('Explore', { parentModel: 'haiku' }))

  expect(rig.seen[0].model).toBe(undefined)
})

test('hook: announces each rewrite with a toast, and only rewrites', async ($, on) => {
  const rig = engine(on)
  await start($)

  await $.agent.spawn(args('Explore'))
  await $.agent.spawn(args('Plan'))

  expect(rig.toasts).toEqual(['router: Explore helper runs on haiku'])
})

test('hook: a failing toast never blocks the spawn', async ($, on) => {
  const rig = engine(on, { toastThrows: true })
  await start($)

  const r = await $.agent.spawn(args('Explore'))

  expect(rig.seen[0].model).toBe('haiku')
  expect(r.agentId).toBe('a1')
})

test('hook: a failing clock never blocks the spawn', async ($, on) => {
  const rig = engine(on, { clockThrows: true })
  await start($)

  const r = await $.agent.spawn(args('Explore'))

  expect(rig.seen[0].model).toBe('haiku')
  expect(r.agentId).toBe('a1')
})

test('hook: a failing state write never blocks the spawn', async ($, on) => {
  const rig = engine(on, { stateSetThrows: true })
  await start($)

  const r = await $.agent.spawn(args('Explore'))

  expect(rig.seen[0].model).toBe('haiku')
  expect(r.agentId).toBe('a1')
})

test('hook: records every decision with what the engine answered', async ($, on) => {
  const rig = engine(on, { answer: m => `resolved-${m ?? 'parent'}` })
  await start($)

  await $.agent.spawn(args('Explore'))
  await $.agent.spawn(args('Plan'))

  expect(rig.decisions()).toEqual([
    { when: 7000, subagentType: 'Explore', from: null, to: 'haiku', reason: 'route table', engineModel: 'resolved-haiku' },
    { when: 7000, subagentType: 'Plan', from: null, to: null, reason: 'not in route table', engineModel: 'resolved-parent' },
  ])
})

test('hook: records the caller-chosen model as "from"', async ($, on) => {
  const rig = engine(on)
  await start($)

  await $.agent.spawn(args('Explore', { model: 'sonnet' }))

  expect(rig.decisions()[0].from).toBe('sonnet')
  expect(rig.decisions()[0].reason).toBe('caller chose a model')
})

test('hook: keeps only the last 20 decisions, newest last', async ($, on) => {
  const rig = engine(on)
  await start($)

  for (let i = 0; i < 25; i++) {
    await $.agent.spawn(args(`type-${i}`))
  }

  const list = rig.decisions()

  expect(list.length).toBe(20)
  expect(list[0].subagentType).toBe('type-5')
  expect(list[19].subagentType).toBe('type-24')
})

// The harness can see config.set, $.model.* (complete, classify, fork) and session.append/compact.
// It cannot see a model switch made by some other route.
test('hook: the router never changes config, the main model or the session', async ($, on) => {
  const rig = engine(on)
  await start($)
  await $.agent.spawn(args('Explore'))
  await $.command.run({ command: 'router', args: 'off' })
  await $.command.run({ command: 'router', args: 'status' })

  expect(rig.forbidden).toEqual([])
  expect(rig.seen.length).toBe(1)
})

test('hook: forks are skipped by type and by the engine fork flag', async ($, on) => {
  const rig = engine(on)
  await start($)

  await $.agent.spawn(args('Explore', { fork: true }))
  await $.agent.spawn(args('fork'))

  expect(rig.seen.map(s => s.model)).toEqual([undefined, undefined])
  expect(rig.decisions().map(d => d.reason)).toEqual(['fork inherits', 'fork inherits'])
  expect(rig.toasts).toEqual([])
})

for (const extra of [{ resume: { agentId: 'x' } }, { isTeammate: true }, { workflow: { runId: 'r' } }]) {
  const name = Object.keys(extra)[0]

  test(`hook: a ${name} spawn is passed through, recorded, no toast`, async ($, on) => {
    const rig = engine(on)
    await start($)

    await $.agent.spawn(args('Explore', extra))

    expect(rig.seen[0].model).toBe(undefined)
    expect(rig.decisions()[0].reason).toBe(`${name} spawn`)
    expect(rig.decisions()[0].to).toBe(null)
    expect(rig.toasts).toEqual([])
  })
}

test('hook: the toast comes after the engine answers', async ($, on) => {
  const order: string[] = []
  const rig = engine(on, {
    answer: m => {
      order.push('engine')

      return m ?? 'x'
    },
    onToast: () => order.push('toast'),
  })
  await start($)

  await $.agent.spawn(args('Explore'))

  expect(order).toEqual(['engine', 'toast'])
  expect(rig.toasts.length).toBe(1)
})

test('hook: if the engine ignored the rewrite there is no savings toast and the reason says so', async ($, on) => {
  const rig = engine(on, { answer: () => 'claude-opus-4-7' })
  await start($)

  await $.agent.spawn(args('Explore'))

  expect(rig.toasts).toEqual([])
  expect(rig.decisions()[0].reason).toBe('engine ignored rewrite (ran claude-opus-4-7)')
  expect(rig.decisions()[0].engineModel).toBe('claude-opus-4-7')
})

test('hook: a full haiku id from the engine still counts as haiku', async ($, on) => {
  const rig = engine(on, { answer: () => 'claude-haiku-4-5' })
  await start($)

  await $.agent.spawn(args('Explore'))

  expect(rig.toasts).toEqual(['router: Explore helper runs on haiku'])
  expect(rig.decisions()[0].reason).toBe('route table')
})

test('hook: only built-in agents are rewritten', async ($, on) => {
  const rig = engine(on)
  await start($)

  await $.agent.spawn(args('Explore', { provider: { plugin: 'some-plugin', tier: 'user' } }))
  await $.agent.spawn(args('Explore', { provider: undefined }))

  expect(rig.seen.map(s => s.model)).toEqual([undefined, undefined])
  expect(rig.decisions().map(d => d.reason)).toEqual(['not a built-in agent', 'not a built-in agent'])
  expect(rig.toasts).toEqual([])
})

// The harness skips a throwing state.get hook, and the engine then answers the atom's default (on).
// So this proves the spawn still completes; it cannot make the engine's own read fail.
test('hook: a failing state read never blocks the spawn', async ($, on) => {
  const rig = engine(on, { stateGetThrows: true })
  await start($)

  const r = await $.agent.spawn(args('Explore'))

  expect(rig.seen.length).toBe(1)
  expect(r.agentId).toBe('a1')
})

test('hook: a throwing decide lets the spawn through unchanged', async ($, on) => {
  const rig = engine(on)
  await start($)

  // a non-string parent model makes the tier lookup throw
  const r = await $.agent.spawn(args('Explore', { parentModel: 42 }))

  expect(rig.seen[0].model).toBe(undefined)
  expect(r.agentId).toBe('a1')
  expect(rig.toasts).toEqual([])
})

test('hook: a denied spawn is recorded as denied, with no toast', async ($, on) => {
  const rig = engine(on, { reply: () => ({ deny: 'too many helpers' }) })
  await start($)

  await $.agent.spawn(args('Explore')).catch(() => undefined)

  expect(rig.toasts).toEqual([])
  expect(rig.decisions()[0].reason).toBe('spawn denied (too many helpers)')
  expect(rig.decisions()[0].engineModel).toBe(null)
})
