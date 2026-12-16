// Pure rules for the tracker band: no engine, no side effects, easy to test.

export type AgentRow = { id: string; description: string; type: string; status: string }
export type Tool = { name: string; detail: string; startedMs: number } | null

export type Input = {
  agents: AgentRow[]
  endedAt: Record<string, number> // when each finished helper was first seen finished
  tool: Tool
  nowMs: number
  width: number
}

export const MAX_HELPERS = 3
export const MAX_ROWS = 5 // the band's height limit, counting the Hide button
export const HIDE_ROWS = 1 // the Hide button sits on its own row below the text
export const SHOW_FINISHED_MS = 30_000
export const NARROW_UNDER = 50

const ACTIVE = new Set(['pending', 'running', 'waiting'])
const FINISHED = new Set(['completed', 'failed', 'killed'])

const LABEL: Record<string, string> = {
  pending: 'starting',
  running: 'running',
  waiting: 'waiting',
  completed: 'done',
  failed: 'failed',
  killed: 'killed',
}

const cut = (text: string, width: number) =>
  text.length <= width ? text : `${text.slice(0, Math.max(0, width - 1))}…`

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function buildLines({ agents, endedAt, tool, nowMs, width }: Input): string[] {
  const active = agents.filter(a => ACTIVE.has(a.status))
  const recent = agents.filter(a => {
    const ended = endedAt[a.id]

    return FINISHED.has(a.status) && ended !== undefined && nowMs - ended < SHOW_FINISHED_MS
  })

  if (width < NARROW_UNDER) {
    if (active.length > 0) {
      return [cut(`${plural(active.length, 'agent')} running`, width)]
    }

    return recent.length > 0 ? [cut(`${plural(recent.length, 'agent')} finished`, width)] : []
  }

  const helpers = [...active, ...recent]
  // The whole band, with the Hide button, stays within MAX_ROWS: the Now line and Hide
  // take their rows first, the helpers (and a "+N more") get what is left.
  const lineBudget = MAX_ROWS - HIDE_ROWS - (tool !== null ? 1 : 0)
  const shown = helpers.length <= Math.min(MAX_HELPERS, lineBudget) ? helpers.length : Math.min(MAX_HELPERS, lineBudget - 1)
  const lines = helpers
    .slice(0, shown)
    .map(a => cut(`▸ ${a.type}: ${a.description} · ${LABEL[a.status] ?? a.status}`, width))

  if (helpers.length > shown) {
    lines.push(`+${helpers.length - shown} more`)
  }

  if (tool !== null) {
    const seconds = Math.max(0, Math.floor((nowMs - tool.startedMs) / 1000))
    const what = tool.detail === '' ? tool.name : `${tool.name}: ${tool.detail}`
    lines.push(cut(`Now: ${what} · ${seconds}s`, width))
  }

  return lines
}

// The short detail after the tool name in the Now line: the tool's own `description`
// or a `file_path`, first line only. It never uses the raw `command` or a search
// `pattern`: both are text the user typed and can hold a token or password. A
// description or path is still shown as given, so this is a reduction, not a guarantee.
export function detailOf(input: unknown): string {
  const fields = (typeof input === 'object' && input !== null ? input : {}) as Record<string, unknown>

  for (const key of ['description', 'file_path']) {
    const value = fields[key]

    if (typeof value === 'string') {
      const firstLine = (value.replace(/\r/g, '').split('\n').find(line => line.trim() !== '') ?? '').trim()

      if (firstLine !== '') {
        return firstLine.slice(0, 60)
      }
    }
  }

  return ''
}
