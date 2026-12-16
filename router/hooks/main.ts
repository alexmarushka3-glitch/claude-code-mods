// Pure rules for picking the main model from the task. No engine calls.

export type Tier = 'simple' | 'normal' | 'hard'

export const FOLLOW_UP = 'follow-up that only continues the earlier task (yes, ok, do it, keep going)'

// What the small classifier chooses between. Its answer is one of these strings.
export const LABELS: Record<string, Tier> = {
  'simple: quick question, chat, explanation, note, or tiny edit': 'simple',
  'normal: coding, debugging, research or writing that takes several steps': 'normal',
  'hard: stubborn bug, architecture or design decision, large multi-file change, security': 'hard',
}

// What the person typed, without blocks the app glues on (browser instructions, open file, reminders).
// Only tags with - or _ in the name, so pasted HTML stays.
export function typedText(text: string): string {
  return text.replace(/<([a-z]+(?:[_-][a-z]+)+)\b[^>]*>[\s\S]*?<\/\1>/g, '').trim()
}

// A very short reply to an ongoing task keeps its tier without asking the classifier.
export function isShortFollowUp(text: string): boolean {
  return /^(y|yes|yeah|yep|ok|okay|sure|go|go ahead|do it|continue|keep going|next|build it|both|no)\b.{0,20}$/i.test(text.trim())
}

// The request to send instead, or null to leave it alone.
export function rewrite(tier: Tier, current: string): { model?: string; effort?: 'high' } | null {
  const m = current.toLowerCase()

  // Fable, Haiku or anything unknown was picked on purpose: stay out.
  if (!m.includes('opus') && !m.includes('sonnet')) {
    return null
  }

  if (tier === 'simple') {
    // A long-context session is not moved down: it may not fit.
    return m.includes('sonnet') || m.includes('[1m]') ? null : { model: 'sonnet' }
  }

  const up = m.includes('opus') ? {} : { model: 'opus' }

  if (tier === 'hard') {
    return { ...up, effort: 'high' }
  }

  return up.model ? up : null
}

// From this many tokens in context, rereading the chat costs too much to move down.
// Assumes a fresh session with many tools and plugins starts around 70k; tune for your setup.
export const BIG_CHAT = 100_000

// rewrite(), plus: in a big chat that last ran on Opus, never drop back to Sonnet.
export function pick(tier: Tier, current: string, last: string | null, tokens: number): ReturnType<typeof rewrite> {
  const change = rewrite(tier, current)
  const wanted = (change?.model ?? current).toLowerCase()

  if (tokens >= BIG_CHAT && last?.toLowerCase().includes('opus') && wanted.includes('sonnet')) {
    return current.toLowerCase().includes('opus') ? null : { model: 'opus' }
  }

  return change
}
