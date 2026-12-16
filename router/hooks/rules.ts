// Pure routing rules: no engine calls, so they are easy to test.

// Which helper types go to which cheaper model. Everything not listed is left alone.
export const ROUTES: Record<string, string> = {
  Explore: 'haiku',
  'web-fetch': 'haiku',
  'claude-code-guide': 'haiku',
}

export type Verdict = { to: string | null; reason: string }

// Cost tier of a model name or alias: haiku 1 < sonnet 2 < opus/fable 3; null when we cannot tell
// (for example `default`, `inherit`, or a model we have never heard of).
export function tierOf(model: string | undefined): number | null {
  const m = (model ?? '').toLowerCase()

  if (m.includes('haiku')) {
    return 1
  }

  if (m.includes('sonnet')) {
    return 2
  }

  if (m.includes('opus') || m.includes('fable')) {
    return 3
  }

  return null
}

export type SpawnInfo = {
  subagentType: string
  model?: string
  parentModel: string
  fork?: boolean
  resume?: unknown
  isTeammate?: boolean
  workflow?: unknown
  provider?: { plugin: string }
}

export function decide(e: SpawnInfo): Verdict {
  // Forks always inherit; the engine ignores a model on them.
  if (e.subagentType === 'fork' || e.fork === true) {
    return { to: null, reason: 'fork inherits' }
  }

  // Resumed runs, teammates and workflow agents are not ours to reroute.
  for (const key of ['resume', 'isTeammate', 'workflow'] as const) {
    if (e[key]) {
      return { to: null, reason: `${key} spawn` }
    }
  }

  const target = Object.hasOwn(ROUTES, e.subagentType) ? ROUTES[e.subagentType] : undefined

  if (target === undefined) {
    return { to: null, reason: 'not in route table' }
  }

  // Only the engine's own agents: a plugin agent that happens to be named Explore is not ours.
  if (e.provider?.plugin !== 'engine') {
    return { to: null, reason: 'not a built-in agent' }
  }

  // Whoever called the Agent tool picked a model on purpose: respect it.
  if (e.model) {
    return { to: null, reason: 'caller chose a model' }
  }

  const parent = tierOf(e.parentModel)

  if (parent === null) {
    return { to: null, reason: 'parent model tier unknown' }
  }

  // Never raise cost: only go to a strictly cheaper tier than the parent.
  if ((tierOf(target) ?? Infinity) >= parent) {
    return { to: null, reason: 'parent is not more expensive' }
  }

  return { to: target, reason: 'route table' }
}

// Reads the engine's answer without ever throwing: anything that is not an object counts as "no answer".
export function answerOf(result: unknown): { model: string | null; denied: string | null } {
  if (typeof result !== 'object' || result === null) {
    return { model: null, denied: null }
  }

  const r = result as { model?: unknown; deny?: unknown }

  return {
    model: typeof r.model === 'string' ? r.model : null,
    denied: r.deny === undefined || r.deny === null ? null : String(r.deny),
  }
}
