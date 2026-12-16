import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register, Timer } from 'claude-code'

import type { Snapshot } from '../types'
import { buildLines, detailOf } from './format'
import { quietly, shouldStopTimer } from './safe'

// Read-only: it lists helpers and watches tool calls. It never changes a
// setting, a model or any file.
const empty: Snapshot = { agents: [], endedAt: {}, calls: [], nowMs: 0 }
const snapshot = atom({ plugin: 'tracker', key: 'snapshot' } as const, empty)
const isHidden = atom({ plugin: 'tracker', key: 'isHidden' } as const, false)

const REFRESH_MS = 3000
const FINISHED = new Set(['completed', 'failed', 'killed'])

let timer: Timer | null = null
let callSeq = 0

function stopTimer() {
  timer?.cancel()
  timer = null
}

async function refresh($: EngineInterface) {
  const now = await $.clock.now()
  const list = await $.agent.list()

  await update($, snapshot, prev => {
    if (prev.agents.length === 0 && list.length === 0 && prev.calls.length === 0) {
      return prev
    }

    const endedAt: Record<string, number> = {}

    for (const a of list) {
      if (FINISHED.has(a.status)) {
        endedAt[a.id] = prev.endedAt[a.id] ?? now
      }
    }

    return {
      agents: list.map(a => ({ id: a.id, description: a.description, type: a.type, status: a.status })),
      endedAt,
      calls: prev.calls,
      nowMs: now,
    }
  })
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)

    stopTimer()
    await quietly(() => {
      timer = $.clock.every(REFRESH_MS, () => void quietly(() => refresh($)))
    })
    await quietly(() => refresh($))

    return result
  })

  on('session.end', async (_, e, next) => {
    if (shouldStopTimer(e.reason)) {
      stopTimer()
    }

    return next(e)
  })

  on('agent.spawn', async ($, e, next) => {
    const result = await next(e)
    await quietly(() => refresh($))

    return result
  })

  on('tool.call', async ($, e, next) => {
    // Only the main conversation's own tool calls; a helper's calls have an agentId.
    const isMain = (e as { agentId?: string }).agentId === undefined
    const id = ++callSeq

    if (isMain) {
      // Cosmetic: if this fails the real tool call must still run.
      await quietly(async () => {
        const now = await $.clock.now()
        await update($, snapshot, s => ({
          ...s,
          calls: [...s.calls, { id, name: (e as { tool?: string }).tool ?? 'tool', detail: detailOf(e), startedMs: now }],
          nowMs: now,
        }))
      })
    }

    try {
      return await next(e)
    } finally {
      if (isMain) {
        // Remove only this call: others may still be running in parallel.
        await quietly(() => update($, snapshot, s => ({ ...s, calls: s.calls.filter(c => c.id !== id) })))
      }
    }
  })

  on('turn.complete', async ($, e, next) => {
    const result = await next(e)

    // A helper finishing its own turn says nothing about the main loop's tool.
    if ((e as { agentId?: string }).agentId === undefined) {
      await quietly(() => update($, snapshot, s => ({ ...s, calls: [] })))
    }

    await quietly(() => refresh($))

    return result
  })

  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const snap: Snapshot = { ...empty, ...(await read($, snapshot)) }
    const shown = snap.calls[snap.calls.length - 1] ?? null
    const tool = shown === null ? null : { name: shown.name, detail: shown.detail, startedMs: shown.startedMs }
    const lines = buildLines({ ...snap, tool, width: e.props.bodyColumns })

    if (e.props.hasSurvey || lines.length === 0 || (await read($, isHidden))) {
      return next(e)
    }

    // Ask the steps beneath first: another mod (e.g. manifest) may draw its own band
    // here, and only one tree wins unless each keeps what is beneath it.
    let below: unknown = null

    try {
      below = await next(e)
    } catch {
      below = null
    }

    const { Box, Button, Text } = $.ui.resolve(e)
    // `{ type: 'engine' }` is the engine's own drawing, not another mod's tree
    const other = (below as { type?: string } | null)?.type === 'engine' ? null : below

    return (
      <Box flexDirection="column">
        {lines.map((line, i) => (
          <Text key={`line-${i}`} dimColor>
            {line}
          </Text>
        ))}
        <Button key="hide" label="Hide" onPress={() => update($, isHidden, () => true)} />
        {other as never}
      </Box>
    )
  })
}
