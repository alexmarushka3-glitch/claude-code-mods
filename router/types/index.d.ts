// What the router keeps in atoms (the session's), under its own name.
export type Decision = {
  when: number // clock.now() at the decision
  subagentType: string
  from: string | null // the model the caller asked for (null = none)
  to: string | null // the model the router set (null = left alone)
  reason: string
  engineModel: string | null // what the engine answered (AgentSpawnResult.model); null if it did not answer
}

declare module 'claude-code' {
  interface PluginState {
    router: { enabled: boolean; decisions: Decision[]; mainOn: boolean; tier: 'simple' | 'normal' | 'hard' | null; used: string | null }
  }
}
