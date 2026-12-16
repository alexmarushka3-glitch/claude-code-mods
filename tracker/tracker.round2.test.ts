// Fix round 2 (Nov 21, 2026): /clear keeps the timer, cosmetic code never breaks real work,
// detail edge cases. Written before the fixes.
import { expect, test } from 'claude-code/testing'

import { detailOf } from './hooks/format'
import { shouldStopTimer } from './hooks/safe'
import { waitFor } from './testkit'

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
const TURN_DONE = { answer: '', durationMs: 1, isAborted: false, reason: 'answer', turnId: 't9' } as const

test('round2: a /clear keeps the refresh timer, any other end stops it', () => {
  expect(shouldStopTimer('clear')).toBe(false)
  expect(shouldStopTimer('logout')).toBe(true)
  expect(shouldStopTimer('prompt_input_exit')).toBe(true)
  expect(shouldStopTimer('other')).toBe(true)
})

test('round2: detail uses the first non-blank line, and skips a blank field for the next', () => {
  expect(detailOf({ description: '\nfoo', file_path: '/a.ts' })).toBe('foo')
  expect(detailOf({ description: '   ', file_path: '/a.ts' })).toBe('/a.ts')
  expect(detailOf({ description: '\n\n' })).toBe('')
})

test('round2: detail drops carriage returns and trims', () => {
  expect(detailOf({ description: 'Run tests\r\nsecond' })).toBe('Run tests')
  expect(detailOf({ description: '  padded  ' })).toBe('padded')
})

test('round2: a failing clock never stops the real tool call', async ($, on) => {
  let ran = false

  on('agent.list', () => ({ value: [HELPER] }))
  on('clock.now', () => {
    throw new Error('clock is down')
  })
  on('tool.call', () => {
    ran = true

    return { result: {} }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'Read', file_path: 'a.txt' })

  expect(ran).toBe(true)
})

test('round2: turn.complete still finishes when the helper list fails', async ($, on) => {
  let release: () => void = () => {}
  let inFlight = false

  on('agent.list', () => {
    throw new Error('list is down')
  })
  on('clock.now', () => ({ value: 5_000 }))
  on('tool.call', async () => {
    inFlight = true
    await new Promise<void>(resolve => {
      release = resolve
    })

    return { result: {} }
  })
  on('turn.complete', () => ({ text: 'finished' }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const call = $.tool.call({ tool: 'Read', file_path: 'a.txt' })
  await waitFor(() => inFlight)

  const done = await $.turn.complete(TURN_DONE)

  expect(done.text).toBe('finished')
  release()
  await call
})

test('round2: agent.spawn still finishes when the helper list fails', async ($, on) => {
  on('agent.list', () => {
    throw new Error('list is down')
  })
  on('clock.now', () => ({ value: 5_000 }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('agent.spawn', () => ({ model: 'haiku' }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const spawned = await $.agent.spawn({ description: 'Job', type: 'Explore', prompt: 'go' })

  expect(spawned).toBeDefined()
})

// Guard only: the harness cannot drive the timer, so this proves the session.end hook
// passes the event through and returns its session id, nothing about the timer itself.
// The timer rule is covered by the shouldStopTimer unit test above.
test('round2: the session.end hook passes the end through and returns the session id', async ($, on) => {
  on('agent.list', () => ({ value: [HELPER] }))
  on('clock.now', () => ({ value: 5_000 }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.end', (_, e) => ({ sessionId: e.sessionId }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const ended = await $.session.end({ reason: 'clear', sessionId: 's1', resume: false })

  expect(ended.sessionId).toBe('s1')
})
