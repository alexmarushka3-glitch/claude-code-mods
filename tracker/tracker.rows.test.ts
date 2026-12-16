// The band must never grow past 5 rows, counting the Hide button (design anti-goal).
import { expect, test } from 'claude-code/testing'

import { buildLines, HIDE_ROWS, MAX_ROWS } from './hooks/format'
import type { AgentRow } from './hooks/format'

const NOW = 1_000_000
const running = (n: number): AgentRow[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `h${i + 1}`,
    status: 'running',
    description: `Job ${i + 1}`,
    type: 'Explore',
  }))
const tool = { name: 'Bash', detail: 'Run it', startedMs: NOW - 2000 }
const base = { endedAt: {} as Record<string, number>, nowMs: NOW, width: 100 }

test('rows: the cap is 5 rows including the Hide button', () => {
  expect(MAX_ROWS).toBe(5)
  expect(HIDE_ROWS).toBe(1)
})

test('rows: with a tool running, 2 helpers and a tool line all show', () => {
  const lines = buildLines({ ...base, agents: running(2), tool })

  expect(lines).toEqual(['▸ Explore: Job 1 · running', '▸ Explore: Job 2 · running', 'Now: Bash: Run it · 2s'])
})

test('rows: with a tool running, 3 helpers still show whole (3 + Now + Hide = 5)', () => {
  const lines = buildLines({ ...base, agents: running(3), tool })

  expect(lines.length).toBe(4)
  expect(lines.some(l => l.startsWith('+'))).toBe(false)
})

test('rows: with a tool running, 4 helpers show 2 plus "+2 more"', () => {
  const lines = buildLines({ ...base, agents: running(4), tool })

  expect(lines).toEqual([
    '▸ Explore: Job 1 · running',
    '▸ Explore: Job 2 · running',
    '+2 more',
    'Now: Bash: Run it · 2s',
  ])
})

test('rows: with a tool running, 5 helpers show 2 plus "+3 more"', () => {
  const lines = buildLines({ ...base, agents: running(5), tool })

  expect(lines).toEqual([
    '▸ Explore: Job 1 · running',
    '▸ Explore: Job 2 · running',
    '+3 more',
    'Now: Bash: Run it · 2s',
  ])
})

test('rows: with no tool, 5 helpers still show 3 plus "+2 more"', () => {
  const lines = buildLines({ ...base, agents: running(5), tool: null })

  expect(lines).toEqual([
    '▸ Explore: Job 1 · running',
    '▸ Explore: Job 2 · running',
    '▸ Explore: Job 3 · running',
    '+2 more',
  ])
})

test('rows: any mix of helpers and tool stays within the cap with Hide', () => {
  for (let n = 0; n <= 12; n++) {
    for (const t of [null, tool]) {
      const lines = buildLines({ ...base, agents: running(n), tool: t })

      if (lines.length > 0) {
        expect(lines.length + HIDE_ROWS).toBeLessThanOrEqual(MAX_ROWS)
      }
    }
  }
})
