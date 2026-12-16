import { expect, test } from 'claude-code/testing'

import { answerOf, decide, tierOf } from './hooks/rules'

test('rules: tierOf ranks haiku < sonnet < opus/fable and knows nothing else', () => {
  expect(tierOf('haiku')).toBe(1)
  expect(tierOf('claude-haiku-4-5')).toBe(1)
  expect(tierOf('sonnet')).toBe(2)
  expect(tierOf('claude-sonnet-5-5[1m]')).toBe(2)
  expect(tierOf('opus')).toBe(3)
  expect(tierOf('claude-opus-4-7')).toBe(3)
  expect(tierOf('fable')).toBe(3)
  expect(tierOf('default')).toBe(null)
  expect(tierOf('')).toBe(null)
  expect(tierOf(undefined)).toBe(null)
})

const spawn = (subagentType: string, parentModel = 'claude-opus-4-7', model?: string) => ({
  subagentType,
  parentModel,
  model,
  provider: { plugin: 'engine', tier: 'core' },
})

test('rules: default table sends Explore, web-fetch, claude-code-guide to haiku', () => {
  for (const type of ['Explore', 'web-fetch', 'claude-code-guide']) {
    expect(decide(spawn(type)).to).toBe('haiku')
  }
})

test('rules: every other type is left alone', () => {
  for (const type of ['general-purpose', 'Plan', 'code-reviewer', 'some-plugin:agent', 'unknown-thing', 'explore']) {
    const v = decide(spawn(type))
    expect(v.to).toBe(null)
    expect(v.reason).toBe('not in route table')
  }
})

test('rules: an explicit model is never changed', () => {
  const v = decide(spawn('Explore', 'claude-opus-4-7', 'sonnet'))
  expect(v.to).toBe(null)
  expect(v.reason).toBe('caller chose a model')
})

test('rules: forks are never touched', () => {
  const v = decide(spawn('fork'))
  expect(v.to).toBe(null)
  expect(v.reason).toBe('fork inherits')
})

test('rules: never raises cost (target must be cheaper than the parent)', () => {
  expect(decide(spawn('Explore', 'sonnet')).to).toBe('haiku')
  expect(decide(spawn('Explore', 'fable')).to).toBe('haiku')
  expect(decide(spawn('Explore', 'haiku')).to).toBe(null)
  expect(decide(spawn('Explore', 'claude-haiku-4-5')).reason).toBe('parent is not more expensive')
})

test('rules: an unknown parent model is left alone', () => {
  const v = decide(spawn('Explore', 'mystery-model-9'))
  expect(v.to).toBe(null)
  expect(v.reason).toBe('parent model tier unknown')
  expect(decide(spawn('Explore', '')).to).toBe(null)
})

test('rules: tierOf knows the newer ids and suffixes', () => {
  expect(tierOf('claude-haiku-5-5')).toBe(1)
  expect(tierOf('claude-opus-5-5')).toBe(3)
  expect(tierOf('claude-fable-5-1')).toBe(3)
  expect(tierOf('sonnet[1m]')).toBe(2)
  expect(tierOf('opus[1m]')).toBe(3)
})

test('rules: parent best and default give no rewrite, opusplan counts as opus', () => {
  expect(tierOf('opusplan')).toBe(3)
  expect(decide(spawn('Explore', 'opusplan')).to).toBe('haiku')
  expect(decide(spawn('Explore', 'best')).to).toBe(null)
  expect(decide(spawn('Explore', 'best')).reason).toBe('parent model tier unknown')
  expect(decide(spawn('Explore', 'default')).to).toBe(null)
})

test('rules: parent ids across tiers', () => {
  expect(decide(spawn('Explore', 'claude-haiku-5-5')).to).toBe(null)
  expect(decide(spawn('Explore', 'claude-opus-5-5')).to).toBe('haiku')
  expect(decide(spawn('Explore', 'claude-fable-5-1')).to).toBe('haiku')
  expect(decide(spawn('Explore', 'sonnet[1m]')).to).toBe('haiku')
  expect(decide(spawn('Explore', 'opus[1m]')).to).toBe('haiku')
})

test('rules: skip flags and non-engine providers', () => {
  expect(decide({ ...spawn('Explore'), fork: true }).reason).toBe('fork inherits')
  expect(decide({ ...spawn('Explore'), resume: {} }).reason).toBe('resume spawn')
  expect(decide({ ...spawn('Explore'), isTeammate: true }).reason).toBe('isTeammate spawn')
  expect(decide({ ...spawn('Explore'), workflow: {} }).reason).toBe('workflow spawn')
  expect(decide({ ...spawn('Explore'), provider: { plugin: 'x', tier: 'user' } }).reason).toBe('not a built-in agent')
})

// The harness refuses a non-object answer before our hook sees it, so the guard is tested directly.
test('rules: answerOf never throws and treats a non-object as no answer', () => {
  const none = { model: null, denied: null }

  expect(answerOf(undefined)).toEqual(none)
  expect(answerOf(null)).toEqual(none)
  expect(answerOf('oops')).toEqual(none)
  expect(answerOf(42)).toEqual(none)
  expect(answerOf({ model: 7 })).toEqual(none)
  expect(answerOf({ model: 'haiku', agentId: 'a' })).toEqual({ model: 'haiku', denied: null })
  expect(answerOf({ deny: 'no' })).toEqual({ model: null, denied: 'no' })
})
