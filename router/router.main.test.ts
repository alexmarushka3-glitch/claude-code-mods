import { expect, test } from 'claude-code/testing'

import { LABELS, isShortFollowUp, pick, rewrite, typedText } from './hooks/main'
import { engine, start } from './testkit'

const label = (tier: string) => Object.keys(LABELS).find(k => k.startsWith(tier)) as string

test('main rules: simple moves opus down, hard raises effort, normal moves sonnet up', () => {
  expect(rewrite('simple', 'claude-opus-5-5')).toEqual({ model: 'sonnet' })
  expect(rewrite('normal', 'claude-opus-5-5')).toBe(null)
  expect(rewrite('normal', 'claude-sonnet-5-5')).toEqual({ model: 'opus' })
  expect(rewrite('hard', 'claude-sonnet-5-5')).toEqual({ model: 'opus', effort: 'high' })
  expect(rewrite('hard', 'claude-opus-5-5')).toEqual({ effort: 'high' })
})

test('main rules: a deliberate fable or haiku choice and long context are left alone', () => {
  expect(rewrite('simple', 'claude-fable-5-2')).toBe(null)
  expect(rewrite('hard', 'claude-haiku-5-5')).toBe(null)
  expect(rewrite('simple', 'claude-opus-5-5[1m]')).toBe(null)
})

test('main rules: short replies count as follow-ups, real tasks do not', () => {
  expect(isShortFollowUp('yes')).toBe(true)
  expect(isShortFollowUp('ok do it')).toBe(true)
  expect(isShortFollowUp('fix the login bug')).toBe(false)
  expect(isShortFollowUp('now redesign the whole data layer of the app')).toBe(false)
})

test('main rules: app-added blocks are dropped, pasted HTML stays', () => {
  const glued = `<browser_instruction># Chrome\n${'x'.repeat(3000)}</browser_instruction>\nwhat is two plus two`

  expect(typedText(glued)).toBe('what is two plus two')
  expect(typedText('<ide_opened_file>a.ts</ide_opened_file> hi')).toBe('hi')
  expect(typedText('fix <div>this</div>')).toBe('fix <div>this</div>')
})

test('main rules: a big chat moves up but never back down', () => {
  expect(pick('simple', 'claude-opus-5-5', 'claude-opus-5-5', 30_000)).toEqual({ model: 'sonnet' })
  expect(pick('simple', 'claude-opus-5-5', 'claude-opus-5-5', 150_000)).toBe(null)
  expect(pick('simple', 'claude-opus-5-5', 'sonnet', 150_000)).toEqual({ model: 'sonnet' })
  expect(pick('hard', 'claude-opus-5-5', 'sonnet', 150_000)).toEqual({ effort: 'high' })
  expect(pick('simple', 'claude-sonnet-5-5', 'opus', 150_000)).toEqual({ model: 'opus' })
  expect(pick('simple', 'claude-opus-5-5', null, 150_000)).toEqual({ model: 'sonnet' })
})

test('main hook: in a big chat the model stays on opus', async ($, on) => {
  const answers = [label('normal'), label('simple')]
  engine(on, { classify: () => answers.shift() })
  const sent: string[] = []
  on('session.usage', () => ({ value: { context: { tokens: 150_000 } } }) as never)
  on('ui.status', () => ({ value: undefined }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.step', async function* (_, e) {
    sent.push(e.model)

    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [] } as never
  })
  await start($)

  for (const [turnId, text] of [['t1', 'fix the failing build'], ['t2', 'what is two plus two']]) {
    await $.turn.start({ turnId, text })

    for await (const _ of $.turn.step({ turnId, index: 0, model: 'claude-opus-5-5', messageCount: 1 })) {
      // drain the stream
    }
  }

  expect(sent).toEqual(['claude-opus-5-5', 'claude-opus-5-5'])
})

test('main hook: the model changes between prompts and helpers are untouched', async ($, on) => {
  const answers = [label('simple'), label('hard')]
  engine(on, { classify: () => answers.shift() })
  const sent: { model: string; effort?: unknown }[] = []
  on('ui.status', () => ({ value: undefined }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('turn.step', async function* (_, e) {
    sent.push({ model: e.model, effort: e.effort })

    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [] } as never
  })
  await start($)

  const step = async (turnId: string, extra: object = {}) => {
    for await (const _ of $.turn.step({ turnId, index: 0, model: 'claude-opus-5-5', messageCount: 1, ...extra })) {
      // drain the stream
    }
  }

  await $.turn.start({ turnId: 't1', text: 'what time zone is Chicago' })
  await step('t1')
  await step('t1', { agentId: 'helper' })
  await $.turn.start({ turnId: 't2', text: 'redesign the data layer' })
  await step('t2')

  expect(sent.map(s => s.model)).toEqual(['sonnet', 'claude-opus-5-5', 'claude-opus-5-5'])
  expect(sent[2].effort).toBe('high')
})
