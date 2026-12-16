import { expect, test } from 'claude-code/testing'

import { buildLines } from './hooks/format'
import type { AgentRow } from './hooks/format'

const NOW = 1_000_000

const agent = (id: string, status: string, description = 'Find the setting', type = 'Explore'): AgentRow => ({
  id,
  status,
  description,
  type,
})

const base = { agents: [] as AgentRow[], endedAt: {} as Record<string, number>, tool: null, nowMs: NOW, width: 100 }

test('tracker: shows nothing when idle', () => {
  expect(buildLines(base)).toEqual([])
})

test('tracker: one line per running helper', () => {
  const lines = buildLines({ ...base, agents: [agent('a', 'running'), agent('b', 'waiting', 'Review diff', 'code-reviewer')] })

  expect(lines).toEqual(['▸ Explore: Find the setting · running', '▸ code-reviewer: Review diff · waiting'])
})

test('tracker: max 3 helpers then +N more', () => {
  const five = ['a', 'b', 'c', 'd', 'e'].map(id => agent(id, 'running', `Job ${id}`))
  const lines = buildLines({ ...base, agents: five })

  expect(lines.length).toBe(4)
  expect(lines[0]).toBe('▸ Explore: Job a · running')
  expect(lines[2]).toBe('▸ Explore: Job c · running')
  expect(lines[3]).toBe('+2 more')
})

test('tracker: finished helper shows 30 seconds then goes', () => {
  const done = [agent('a', 'completed', 'Find the setting')]

  expect(buildLines({ ...base, agents: done, endedAt: { a: NOW - 10_000 } })).toEqual(['▸ Explore: Find the setting · done'])
  expect(buildLines({ ...base, agents: done, endedAt: { a: NOW - 30_000 } })).toEqual([])
  expect(buildLines({ ...base, agents: done, endedAt: {} })).toEqual([])
})

test('tracker: narrow width shows one compact line', () => {
  const three = ['a', 'b', 'c'].map(id => agent(id, 'running'))

  expect(buildLines({ ...base, agents: three, width: 49 })).toEqual(['3 agents running'])
  expect(buildLines({ ...base, agents: [agent('a', 'running')], width: 49 })).toEqual(['1 agent running'])
  expect(buildLines({ ...base, agents: three, width: 50 }).length).toBe(3)
  expect(
    buildLines({ ...base, agents: [agent('a', 'completed')], endedAt: { a: NOW - 1000 }, width: 40 }),
  ).toEqual(['1 agent finished'])
  expect(buildLines({ ...base, agents: three, tool: { name: 'Bash', detail: 'ls', startedMs: NOW - 5000 }, width: 40 })).toEqual([
    '3 agents running',
  ])
})

test('tracker: long text is cut to the width', () => {
  const long = agent('a', 'running', 'x'.repeat(200))
  const [line] = buildLines({ ...base, agents: [long], width: 60 })

  expect(line.length).toBe(60)
  expect(line.endsWith('…')).toBe(true)
})

test('tracker: now line shows the tool and clears at turn end', () => {
  const tool = { name: 'Bash', detail: 'npm test', startedMs: NOW - 12_400 }

  expect(buildLines({ ...base, tool })).toEqual(['Now: Bash: npm test · 12s'])
  expect(buildLines({ ...base, tool: { name: 'Read', detail: '', startedMs: NOW - 2000 } })).toEqual(['Now: Read · 2s'])
  expect(buildLines({ ...base, tool: null })).toEqual([])

  const withHelper = buildLines({ ...base, agents: [agent('a', 'running')], tool })

  expect(withHelper).toEqual(['▸ Explore: Find the setting · running', 'Now: Bash: npm test · 12s'])
})

test('tracker: failed and killed helpers are labelled', () => {
  const lines = buildLines({
    ...base,
    agents: [agent('a', 'failed', 'Job a'), agent('b', 'killed', 'Job b')],
    endedAt: { a: NOW - 1000, b: NOW - 2000 },
  })

  expect(lines).toEqual(['▸ Explore: Job a · failed', '▸ Explore: Job b · killed'])
})

const BAND = {
  plugin: 'tracker',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isWorking: true,
    maxRows: 10,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 8 },
    view: {},
  },
} as const

test('tracker: band draws through the engine on the terminal surface', async ($, on) => {
  on('agent.list', () => ({
    value: [{ id: 'a', description: 'Find the setting', type: 'Explore', status: 'running' }],
  }))
  on('clock.now', () => ({ value: 5_000 }))
  on('tool.call', async () => {
    // This hook stands for the engine, so it runs while the call is in flight:
    // the "now" line must be on screen right here.
    const during = await $.ui.mount({ ...BAND, surface: 'terminal' })
    expect((await during.find({ type: 'Text', text: /Now: Bash: List files/ }))?.text).toContain('Now: Bash: List files')
    await during.unmount()

    return { result: {} }
  })
  on('session.start', (_, e) => ({ cwd: e.cwd }))

  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'Bash', command: 'ls', description: 'List files' })

  const ui = await $.ui.mount({ ...BAND, surface: 'terminal' })

  expect((await ui.find({ type: 'Text', text: /Explore: Find the setting · running/ }))?.text).toContain('running')
  // the tool call has returned, so the "now" line is gone
  expect(await ui.find({ type: 'Text', text: /Now:/ })).toBeUndefined()
  await ui.unmount()
})
