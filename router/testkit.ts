// Shared test helper: stands for the engine beneath the router.
// It answers spawns, keeps atoms in memory (the test reads them back), and can be told to fail.
import type { Decision } from './types'

export type Opts = {
  answer?: (model?: string) => string // what the engine says it ran the helper on
  toastThrows?: boolean
  clockThrows?: boolean
  stateSetThrows?: boolean
  registerThrows?: boolean
  stateGetThrows?: boolean
  onToast?: () => void
  classify?: () => string | undefined // the classifier's answer; without it any classify call is forbidden
  reply?: () => unknown // replaces the engine's whole spawn answer (deny, undefined, a string)
}

export type Rig = {
  seen: { model?: string }[] // spawn inputs that reached the engine
  toasts: string[]
  forbidden: string[] // calls that would change config, the model or the session: must stay empty
  registered: string[]
  store: Map<string, { value: unknown; version: number }>
  decisions: () => Decision[]
  enabled: () => boolean | undefined
}

type Handler = (_: unknown, e: never) => unknown

export function engine(on: unknown, opts: Opts = {}): Rig {
  const o = on as (name: string, fn: Handler) => void
  const rig: Rig = {
    seen: [],
    toasts: [],
    forbidden: [],
    registered: [],
    store: new Map(),
    decisions: () => (rig.store.get('router/decisions')?.value as Decision[] | undefined) ?? [],
    enabled: () => rig.store.get('router/enabled')?.value as boolean | undefined,
  }

  o('session.start', ((_: unknown, e: { cwd: string }) => ({ cwd: e.cwd })) as Handler)
  o('clock.now', (() => {
    if (opts.clockThrows) {
      throw new Error('clock is down')
    }

    return { value: 7_000 }
  }) as Handler)
  o('ui.toast', ((_: unknown, e: { text: string }) => {
    if (opts.toastThrows) {
      throw new Error('toast is down')
    }

    opts.onToast?.()
    rig.toasts.push(e.text)

    return { value: undefined }
  }) as Handler)
  o('command.register', ((_: unknown, e: { name: string }) => {
    if (opts.registerThrows) {
      throw new Error('no commands here')
    }

    rig.registered.push(e.name)

    return { value: { command: e.name } }
  }) as Handler)
  o('command.describe', ((_: unknown, e: { description: string }) => ({ description: e.description, isHidden: false })) as Handler)
  for (const name of ['config.set', 'model.complete', 'model.fork', 'session.append', 'session.compact']) {
    o(name, (() => {
      rig.forbidden.push(name)

      return { deny: 'router must not call this' }
    }) as Handler)
  }

  o('model.classify', (() => {
    if (opts.classify) {
      return { value: opts.classify() }
    }

    rig.forbidden.push('model.classify')

    return { deny: 'router must not call this' }
  }) as Handler)

  o('state.get', ((_: unknown, e: { plugin: string; key: string }) => {
    if (opts.stateGetThrows) {
      throw new Error('state is down')
    }

    return { value: rig.store.get(`${e.plugin}/${e.key}`) ?? { value: undefined, version: 0 } }
  }) as Handler)
  o('state.set', ((_: unknown, e: { plugin: string; key: string; value: unknown }) => {
    if (opts.stateSetThrows) {
      throw new Error('state is down')
    }

    const k = `${e.plugin}/${e.key}`
    const version = (rig.store.get(k)?.version ?? 0) + 1
    rig.store.set(k, { value: e.value, version })

    return { value: { isSet: true, version } }
  }) as Handler)
  o('agent.spawn', ((_: unknown, e: { model?: string }) => {
    rig.seen.push(e)

    if (opts.reply) {
      return opts.reply()
    }

    return { model: (opts.answer ?? ((m?: string) => m ?? 'parent-model'))(e.model), agentId: 'a1' }
  }) as Handler)

  return rig
}

export const start = ($: unknown) =>
  ($ as { session: { start: (a: unknown) => Promise<unknown> } }).session.start({
    cwd: '/',
    surface: 'terminal',
    isInteractive: true,
  })

export const args = (subagentType: string, extra: object = {}) =>
  ({
    description: 'Job',
    prompt: 'go',
    subagentType,
    parentModel: 'claude-opus-4-7',
    provider: { plugin: 'engine', tier: 'core' },
    ...extra,
  }) as never
