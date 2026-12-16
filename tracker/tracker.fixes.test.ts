// Tests for the fixes from the Nov 21, 2026 review. The 9 design tests stay in tracker.test.ts.
import { expect, test } from 'claude-code/testing'

import { buildLines, detailOf } from './hooks/format'
import type { AgentRow } from './hooks/format'
import { quietly } from './hooks/safe'
import { waitFor } from './testkit'

const NOW = 1_000_000
const base = { agents: [] as AgentRow[], endedAt: {} as Record<string, number>, tool: null, nowMs: NOW, width: 100 }

test('fix: a killed helper is labelled "killed", as the design says', () => {
  const lines = buildLines({
    ...base,
    agents: [{ id: 'k', status: 'killed', description: 'Job k', type: 'Explore' }],
    endedAt: { k: NOW - 1000 },
  })

  expect(lines).toEqual(['▸ Explore: Job k · killed'])
})

test('fix: Now detail never shows the command text (it can hold secrets)', () => {
  expect(detailOf({ command: 'curl -H "Authorization: Bearer sk-secret" https://x' })).toBe('')
  expect(detailOf({ command: 'npm test', description: 'Run the unit tests' })).toBe('Run the unit tests')
  expect(detailOf({ file_path: '/src/a.ts' })).toBe('/src/a.ts')
  // a search pattern is what the user typed and can hold a key: never shown
  expect(detailOf({ pattern: 'sk-live-abc123' })).toBe('')
  expect(detailOf({ pattern: 'TODO', file_path: '/src/a.ts' })).toBe('/src/a.ts')
})

test('fix: Now detail handles odd values (objects, arrays, newlines, long text)', () => {
  expect(detailOf({ description: { nested: true } })).toBe('')
  expect(detailOf({ file_path: ['a', 'b'] })).toBe('')
  expect(detailOf({ description: 'first line\nsecond line' })).toBe('first line')
  expect(detailOf({ description: 'x'.repeat(200) }).length).toBe(60)
  expect(detailOf({})).toBe('')
})

const BAND = {
  plugin: 'tracker',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isWorking: true,
    maxRows: 10,
    bodyColumns: 100,
    scroll: { offset: 0, bodyRows: 8 },
    view: {},
  },
} as const

const HELPER = { id: 'h', description: 'Find the setting', type: 'Explore', status: 'running' }
const TURN_DONE = { answer: '', durationMs: 1, isAborted: false, reason: 'answer', turnId: 't1' } as const

test('fix: parallel main-loop tool calls do not clear each other', async ($, on) => {
  const release: Record<string, () => void> = {}
  const started: string[] = []

  on('agent.list', () => ({ value: [HELPER] }))
  on('clock.now', () => ({ value: 5_000 }))
  on('tool.call', async (_, e) => {
    const key = String((e as { file_path?: string }).file_path)
    started.push(key)
    await new Promise<void>(resolve => {
      release[key] = resolve
    })

    return { result: {} }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const a = $.tool.call({ tool: 'Read', file_path: 'a.txt' })
  const b = $.tool.call({ tool: 'Read', file_path: 'b.txt' })

  await waitFor(() => started.length >= 2)

  // both calls are in flight: the newest one (b) is the one shown
  const both = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await both.find({ type: 'Text', text: /Now: Read: b\.txt/ }))?.text).toContain('b.txt')
  expect(await both.find({ type: 'Text', text: /a\.txt/ })).toBeUndefined()
  await both.unmount()

  release['a.txt']()
  await a

  // call a returned, call b is still running: the Now line must still be there, showing b
  const mid = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await mid.find({ type: 'Text', text: /Now: Read: b\.txt/ }))?.text).toContain('b.txt')
  await mid.unmount()

  release['b.txt']()
  await b

  const end = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await end.find({ type: 'Text', text: /Now:/ })).toBeUndefined()
  await end.unmount()
})

test('fix: a helper finishing its turn does not clear the main Now line', async ($, on) => {
  let release: () => void = () => {}
  let inFlight = false

  on('agent.list', () => ({ value: [HELPER] }))
  on('clock.now', () => ({ value: 5_000 }))
  on('tool.call', async () => {
    inFlight = true
    await new Promise<void>(resolve => {
      release = resolve
    })

    return { result: {} }
  })
  on('turn.complete', () => ({ text: '' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const call = $.tool.call({ tool: 'Read', file_path: 'main.txt' })

  await waitFor(() => inFlight)

  await $.turn.complete({ ...TURN_DONE, agentId: 'helper-1' })

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect((await ui.find({ type: 'Text', text: /Now: Read: main\.txt/ }))?.text).toContain('main.txt')
  await ui.unmount()

  release()
  await call
})

test('fix: the end of the main turn clears the Now line', async ($, on) => {
  let release: () => void = () => {}
  let inFlight = false

  on('agent.list', () => ({ value: [HELPER] }))
  on('clock.now', () => ({ value: 5_000 }))
  on('tool.call', async () => {
    inFlight = true
    await new Promise<void>(resolve => {
      release = resolve
    })

    return { result: {} }
  })
  on('turn.complete', () => ({ text: '' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const call = $.tool.call({ tool: 'Read', file_path: 'main.txt' })

  await waitFor(() => inFlight)

  await $.turn.complete(TURN_DONE)

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })
  expect(await ui.find({ type: 'Text', text: /Now:/ })).toBeUndefined()
  await ui.unmount()

  release()
  await call
})

test('fix: a failing helper list never breaks session start', async ($, on) => {
  on('agent.list', () => {
    throw new Error('list is down')
  })
  on('clock.now', () => ({ value: 5_000 }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  const started = await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  expect(started).toBeDefined()
})

test('fix: quietly swallows a failing refresh and reports it', async () => {
  const failed = await quietly(async () => {
    throw new Error('list is down')
  })
  const ok = await quietly(async () => {})

  expect(failed).toBe(false)
  expect(ok).toBe(true)
})

test('fix: quietly also catches a refresh that throws synchronously', async () => {
  const failed = await quietly(() => {
    throw new Error('sync boom')
  })

  expect(failed).toBe(false)
})
