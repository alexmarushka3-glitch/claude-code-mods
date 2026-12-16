// What the tracker keeps in atoms (the session's), under its own name.
export type Call = { id: number; name: string; detail: string; startedMs: number }

export type Snapshot = {
  agents: { id: string; description: string; type: string; status: string }[]
  endedAt: Record<string, number>
  calls: Call[] // main-loop tool calls running now, oldest first; the newest is shown
  nowMs: number
}

declare module 'claude-code' {
  interface PluginState {
    tracker: { snapshot: Snapshot; isHidden: boolean }
  }
}
