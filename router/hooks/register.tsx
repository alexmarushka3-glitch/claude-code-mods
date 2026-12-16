import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Decision } from '../types'
import { FOLLOW_UP, LABELS, isShortFollowUp, pick, typedText } from './main'
import type { Tier } from './main'
import { answerOf, decide, tierOf } from './rules'

// The atoms must be defined in this file (the engine scans it for them).
const enabled = atom({ plugin: 'router', key: 'enabled' } as const, true)
const decisions = atom({ plugin: 'router', key: 'decisions' } as const, [] as Decision[])
const mainOn = atom({ plugin: 'router', key: 'mainOn' } as const, true)
const tier = atom({ plugin: 'router', key: 'tier' } as const, null as Tier | null)
const used = atom({ plugin: 'router', key: 'used' } as const, null as string | null) // model of the last main request

// The router sets the `model` of a helper about to start, and the model (and effort) of main-loop
// requests to match the task. It never calls $.config.set, so no setting is changed.

// How many recent decisions /router status keeps.
const KEEP = 20
const USAGE = 'Usage: /router on | off | status | main on | main off'

// Runs `fn`, swallows any failure. Everything cosmetic or bookkeeping goes through here
// so it can never block a spawn.
async function quietly<T>(fn: () => Promise<T> | T): Promise<T | undefined> {
  try {
    return await fn()
  } catch {
    return undefined
  }
}

async function statusText($: EngineInterface) {
  const on = await read($, enabled)
  const list = await read($, decisions)
  const lines = list.slice(-5).map(d => `${d.subagentType}: ${d.from ?? '-'} -> ${d.to ?? 'unchanged'} (${d.reason}); engine ran ${d.engineModel ?? '?'}`)

  const main = (await read($, mainOn)) ? `on (task: ${(await read($, tier)) ?? 'not judged yet'})` : 'off'

  return [`router is ${on ? 'on' : 'off'}. main model picking is ${main}.`, ...(lines.length ? lines : ['No helpers decided yet.'])].join('\n')
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    // A failed registration must never stop the session from starting.
    await quietly(() =>
      $.command.register({ name: 'router', description: 'Turn helper model routing on or off, or show it', argumentHint: '[on|off|status|main on|main off]' }),
    )

    return next(e)
  })

  // Keep it out of the menu; it still runs when typed in full.
  on('command.describe', { command: 'router' }, async (_, e, next) => {
    const result = await next(e)

    return { ...result, isHidden: true }
  })

  on('command.run', { command: 'router' }, async ($, e) => {
    const arg = String(e.args ?? '').trim().toLowerCase()

    if (arg === 'on' || arg === 'off') {
      await update($, enabled, () => arg === 'on')

      return { text: `router is now ${arg}.` }
    }

    if (arg === 'main on' || arg === 'main off') {
      await update($, mainOn, () => arg === 'main on')
      await quietly(() => $.ui.status(undefined))

      return { text: `main model picking is now ${arg.slice(5)}.` }
    }

    if (arg === '' || arg === 'status') {
      return { text: await statusText($) }
    }

    return { text: USAGE }
  })

  // Judge each prompt on the main loop. Any failure keeps the last judgement.
  on('turn.start', async ($, e, next) => {
    await quietly(async () => {
      const text = typedText(e.text)

      if (e.agentId !== undefined || text === '' || !(await read($, enabled)) || !(await read($, mainOn))) {
        return
      }

      const before = await read($, tier)

      if (before !== null && isShortFollowUp(text)) {
        return
      }

      const label = await $.model.classify(text.slice(0, 2000), [...Object.keys(LABELS), FOLLOW_UP])
      const found = label === undefined ? undefined : LABELS[label]

      if (found !== undefined && found !== before) {
        await update($, tier, () => found)
        await quietly(() => $.ui.status(`router: ${found} task`))
        await quietly(() => $.ui.toast(`router: ${found} task -> ${found === 'simple' ? 'Sonnet' : found === 'hard' ? 'Opus, high effort' : 'Opus'}`))
      }
    })

    return next(e)
  })

  on('turn.step', async function* ($, e, next) {
    let input = e

    try {
      const judged = e.agentId === undefined && (await read($, enabled)) && (await read($, mainOn)) ? await read($, tier) : null
      if (judged !== null) {
        const tokens = (await quietly(async () => (await $.session.usage()).context.tokens)) ?? 0
        const change = pick(judged, e.model, await read($, used), tokens)

        if (change !== null) {
          input = { ...e, ...change }
        }
      }

      if (e.agentId === undefined) {
        const model = input.model
        await quietly(() => update($, used, () => model))
      }
    } catch {
      input = e
    }

    return yield* next(input)
  })

  on('agent.spawn', async ($, e, next) => {
    // Guard: if anything in the decision part fails, the spawn goes on unchanged.
    let input = e
    let decision: Pick<Decision, 'to' | 'reason'> | null = null

    try {
      if (await read($, enabled)) {
        const verdict = decide(e)
        decision = verdict

        if (verdict.to !== null) {
          input = { ...e, model: verdict.to }
        }
      }
    } catch {
      input = e
      decision = null
    }

    const result = await next(input)

    // Bookkeeping after the fact: what we decided next to what the engine answered.
    // The awaits below (toast, log) run before the Agent result is returned, so a hang there would
    // hold that result. Not guarded.
    // The toast and the reason say what the engine actually did, not what we asked for.
    const answer = answerOf(result)

    if (decision !== null && decision.to !== null) {
      if (answer.denied !== null) {
        decision = { to: decision.to, reason: `spawn denied (${answer.denied})` }
      } else if (tierOf(answer.model ?? undefined) === 1) {
        await quietly(() => $.ui.toast(`router: ${e.subagentType} helper runs on haiku`))
      } else {
        decision = { to: decision.to, reason: `engine ignored rewrite (ran ${answer.model ?? '?'})` }
      }
    }

    // The log is for checking what happened; two spawns finishing together may drop an entry.
    // Not atomic on purpose.
    if (decision !== null) {
      const d = decision
      await quietly(async () => {
        const when = (await quietly(() => $.clock.now())) ?? 0
        const row: Decision = {
          when,
          subagentType: e.subagentType,
          from: e.model ?? null,
          to: d.to,
          reason: d.reason,
          engineModel: answer.model,
        }
        await update($, decisions, list => [...list, row].slice(-KEEP))
      })
    }

    return result
  })
}
