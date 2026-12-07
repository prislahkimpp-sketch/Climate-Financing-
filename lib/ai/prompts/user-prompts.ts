// User prompt templates — the instruction layer sent as the final user turn.
//
// Each template maps to the system prompt it is designed for
// (see userPrompt.systemPromptId). Templates may reference {{question}},
// which the server replaces with the user's typed question.
//
// Selecting the active template: AI_USER_PROMPT=<id> in .env
// (defaults to DEFAULT_USER_PROMPT).

export interface UserPromptTemplate {
  id: string
  name: string
  description: string
  template: string
  systemPromptId: string
}

export const USER_PROMPT_TEMPLATES: UserPromptTemplate[] = [
  {
    id: 'chat',
    name: 'Free-form question',
    description: 'Default: sends the question as typed to the data-investigator persona.',
    template: '{{question}}',
    systemPromptId: 'investigator',
  },
  {
    id: 'scan',
    name: 'Anomaly scan request',
    description: 'Asks the anomaly scanner for a ranked red-flag pass; your question can scope it.',
    template: 'Run an anomaly scan over the loaded records.\n{{question}}',
    systemPromptId: 'anomaly-scan',
  },
  {
    id: 'leads',
    name: 'Story leads request',
    description: 'Asks the story-desk persona for fresh, distinct leads grounded in the records.',
    template: 'What stories are in this data right now?\n{{question}}',
    systemPromptId: 'story-leads',
  },
  {
    id: 'explain',
    name: 'Plain-language request',
    description: 'Routes the question to the community explainer persona.',
    template: '{{question}}',
    systemPromptId: 'explainer',
  },
]

export const DEFAULT_USER_PROMPT = 'chat'

export function getUserPrompt(id: string): UserPromptTemplate | undefined {
  return USER_PROMPT_TEMPLATES.find((p) => p.id === id)
}

export function getActiveUserPromptId(): string {
  const override = process.env.AI_USER_PROMPT
  return override && getUserPrompt(override) ? override : DEFAULT_USER_PROMPT
}

export function getActiveUserPrompt(): UserPromptTemplate {
  const prompt = getUserPrompt(getActiveUserPromptId())
  return prompt ?? USER_PROMPT_TEMPLATES[0]
}

export function listUserPrompts(): UserPromptTemplate[] {
  return USER_PROMPT_TEMPLATES
}

export function renderUserPrompt(question: string): string {
  const prompt = getActiveUserPrompt()
  return prompt.template.split('{{question}}').join(question.slice(0, 1000))
}
