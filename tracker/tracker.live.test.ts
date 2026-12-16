// Replays of the live checks, drawn through the engine: parallel tool calls over time (2),
// no description / file path (3), narrow width (5), row count and Hide (6).
// Loose types on purpose: tsc does not cover the root test files (see CLAUDE.md known gaps).
import { expect, mock, test } from 'claude-code/testing'

const band = (bodyColumns: number) =>
  ({
    plugin: 'tracker',
    component: 'AbovePrompt',
    surface: 'terminal',
    props: {
      hasSurvey: false,
      isWorking: true,
      maxRows: 10,
      bodyColumns,
      scroll: { offset: 0, bodyRows: 8 },
      view: {},
    },
  }) as const

const helpers = (n: number) =>
  Array.from({ length: n }, (_, i) => ({
    id: `h${i + 1}`,
    description: `Tracker live test helper ${i + 1}`,
    type: 'general-purpose',
    status: 'running',
  }))

const wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

async function until(ready: () => boolean, ms = 1500) {
  const stop = Date.now() + ms

  while (!ready()) {
    if (Date.now() > stop) {
      throw new Error('until: not ready in time')
    }

    await wait(5)
  }
}

// A tool call that stays in flight until `finish()`.
async function holdCall($: any, on: any, agents: ReturnType<typeof helpers>, input: Record<string, unknown>) {
  let release: () => void = () => {}
  let started = false

  on('agent.list', () => ({ value: agents }))
  on('clock.now', () => ({ value: Date.now() }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('tool.call', async () => {
    started = true
    await new Promise<void>(resolve => {
      release = resolve
    })

    return { result: {} }
  })

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const call = $.tool.call(input)
  await until(() => started)
  await wait(30)

  return async () => {
    release()
    await call
  }
}

async function shown($: any, columns: number) {
  const ui = await $.ui.mount(band(columns))
  const texts = (await ui.findAll({ type: 'Text' })).map((t: { text?: string }) => t.text ?? '')
  const buttons = (await ui.findAll({ type: 'Button' })).length
  await ui.unmount()

  return { texts, buttons }
}

test('live 2: parallel Bash calls: newest first, then the one still running, then nothing', async ($, on) => {
  on('agent.list', () => ({ value: helpers(1) }))
  on('clock.now', () => ({ value: Date.now() }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('tool.call', async (_: unknown, e: { command?: string }) => {
    await wait(String(e.command).startsWith('slow') ? 2400 : 900)

    return { result: {} }
  })

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const slow = $.tool.call({
    tool: 'Bash',
    command: 'slow --token=sk-secret-123',
    description: 'Run the test suite twelve times',
  })
  await wait(50)
  const fast = $.tool.call({ tool: 'Bash', command: 'fast', description: 'Run the unit tests six times' })
  await wait(60)

  let finished = false
  void Promise.all([slow, fast]).then(() => {
    finished = true
  })

  const seen: string[] = []

  for (let i = 0; i < 60; i++) {
    const ui = await $.ui.mount(band(100))
    seen.push((await ui.find({ type: 'Text', text: /Now:/ }))?.text ?? '(no Now line)')
    await ui.unmount()

    if (finished && i > 25) {
      break
    }

    await wait(100)
  }

  const order: string[] = []

  for (const text of seen) {
    const label = text.replace(/ · \d+s$/, '')

    if (order[order.length - 1] !== label) {
      order.push(label)
    }
  }

  expect(order).toEqual([
    'Now: Bash: Run the unit tests six times',
    'Now: Bash: Run the test suite twelve times',
    '(no Now line)',
  ])
  expect(seen.some(t => t.includes('sk-secret') || t.includes('--token'))).toBe(false)
})

test('live 3: a Bash call with no description shows a bare tool name, never the command', async ($, on) => {
  const finish = await holdCall($, on, helpers(1), { tool: 'Bash', command: 'npm test --token=sk-secret-123' })
  const { texts } = await shown($, 100)

  expect(texts.some(t => /^Now: Bash · \d+s$/.test(t))).toBe(true)
  expect(texts.join(' ')).not.toContain('npm test')
  expect(texts.join(' ')).not.toContain('sk-secret')
  await finish()
})

test('live 3b: a Read shows its file path', async ($, on) => {
  const finish = await holdCall($, on, helpers(1), { tool: 'Read', file_path: 'C:/work/notes.txt' })
  const { texts } = await shown($, 100)

  expect(texts.some(t => /^Now: Read: C:\/work\/notes\.txt · \d+s$/.test(t))).toBe(true)
  await finish()
})

test('live 5: under 50 columns is one compact line, 50 columns is the band', async ($, on) => {
  const finish = await holdCall($, on, helpers(4), { tool: 'Bash', command: 'x', description: 'Run something' })
  const narrow = await shown($, 49)
  const wide = await shown($, 50)

  expect(narrow.texts).toEqual(['4 agents running'])
  expect(wide.texts.length).toBe(4)
  expect(wide.texts[2]).toBe('+2 more')
  expect(wide.texts[3]).toMatch(/^Now: Bash: Run something/)
  await finish()
})

test('live 6: 5 helpers and a running tool draw at most 5 rows with Hide, and Hide works', async ($, on) => {
  const finish = await holdCall($, on, helpers(5), { tool: 'Bash', command: 'x', description: 'Run something' })
  const before = await shown($, 100)

  expect(before.buttons).toBe(1)
  expect(before.texts.length + before.buttons).toBeLessThanOrEqual(5)

  const ui = await $.ui.mount(band(100))
  await ui.press({ key: 'hide' })
  await ui.unmount()

  // Nothing drawn: older engines throw on mount, 2.1.346 mounts an empty band.
  let drawnAfterHide = true

  try {
    const after = await shown($, 100)
    drawnAfterHide = after.texts.length + after.buttons > 0
  } catch {
    drawnAfterHide = false
  }

  expect(drawnAfterHide).toBe(false)
  await finish()
})

test('live 7: a helper that is killed shows running, then killed for 30 seconds, then goes', async ($, on) => {
  let clock = 1_000_000
  let status = 'running'
  const turnDone = { answer: '', durationMs: 1, isAborted: false, reason: 'answer', turnId: 't7' }

  on('agent.list', () => ({
    value: [{ id: 'k1', description: 'Tracker kill test helper', type: 'general-purpose', status }],
  }))
  on('clock.now', () => ({ value: clock }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('turn.complete', () => ({ text: '' }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  const lineNow = async () => {
    try {
      return (await shown($, 100)).texts
    } catch {
      return [] as string[] // nothing drawn: the band is not on screen
    }
  }

  const refresh = () => $.turn.complete(turnDone)

  const running = await lineNow()
  expect(running).toEqual(['▸ general-purpose: Tracker kill test helper · running'])

  status = 'killed'
  clock += 3_000
  await refresh()
  const killed = await lineNow()
  expect(killed).toEqual(['▸ general-purpose: Tracker kill test helper · killed'])

  clock += 29_000 // 29 s after it was first seen killed
  await refresh()
  expect(await lineNow()).toEqual(['▸ general-purpose: Tracker kill test helper · killed'])

  clock += 2_000 // 31 s after it was first seen killed
  await refresh()
  expect(await lineNow()).toEqual([])
})

// Check 4 replays: the timer alone (no other event) makes a finished helper's line expire,
// it keeps doing so after a /clear (session.end without a new session.start), and it does
// stop for any other end. The harness reuses one `$`, so this proves the tracker's own logic
// (it does not cancel on clear), not that the real engine keeps the old session's `$` valid.
function timerSetup(on: any) {
  const clock = mock.clock(on, { now: 1_000_000 })
  let status = 'running'

  on('agent.list', () => ({
    value: [{ id: 'k1', description: 'Baseline timer helper', type: 'general-purpose', status }],
  }))
  on('session.start', (_: unknown, e: { cwd: string }) => ({ cwd: e.cwd }))
  on('session.end', (_: unknown, e: { sessionId: string }) => ({ sessionId: e.sessionId }))

  return {
    clock,
    finish: () => {
      status = 'completed'
    },
  }
}

const bandTexts = async ($: any) => {
  try {
    return (await shown($, 100)).texts
  } catch {
    return [] as string[] // nothing drawn
  }
}

const RUNNING = '▸ general-purpose: Baseline timer helper · running'
const DONE = '▸ general-purpose: Baseline timer helper · done'

test('live 4a: with no other activity the timer shows done, then removes the line after 30 seconds', async ($, on) => {
  const { clock, finish } = timerSetup(on)

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(await bandTexts($)).toEqual([RUNNING])

  finish()
  await clock.advance(3_000) // one timer tick sees it finished
  expect(await bandTexts($)).toEqual([DONE])

  await clock.advance(27_000) // 27 s after first seen done: still shown
  expect(await bandTexts($)).toEqual([DONE])

  await clock.advance(6_000) // 33 s: gone, with no event but the timer
  expect(await bandTexts($)).toEqual([])
})

test('live 4b: after a /clear (session.end, no new session.start) the timer keeps going and the line still expires', async ($, on) => {
  const { clock, finish } = timerSetup(on)

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  finish()
  await clock.advance(3_000)
  expect(await bandTexts($)).toEqual([DONE])

  await $.session.end({ reason: 'clear', sessionId: 's1', resume: false })

  await clock.advance(27_000)
  expect(await bandTexts($)).toEqual([DONE])
  await clock.advance(6_000)
  expect(await bandTexts($)).toEqual([])
})

test('live 4c (control): any other session end stops the timer, so the band stays stuck', async ($, on) => {
  const { clock, finish } = timerSetup(on)

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  finish()
  await $.session.end({ reason: 'logout', sessionId: 's1', resume: false })

  await clock.advance(60_000)
  // nothing refreshed it: still the old running line, which is what a dead timer looks like
  expect(await bandTexts($)).toEqual([RUNNING])
})
