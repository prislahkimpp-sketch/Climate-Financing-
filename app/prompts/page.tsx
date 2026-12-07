import { ArrowLeft, Braces, MessageSquareText } from 'lucide-react'
import Link from 'next/link'
import { CopyButton } from '@/components/prompts/copy-button'
import { site } from '@/lib/site'
import {
  DEFAULT_SYSTEM_PROMPT,
  getActiveSystemPromptId,
  listSystemPrompts,
  OUTPUT_CONTRACT,
} from '@/lib/ai/prompts/system-prompts'
import {
  DEFAULT_USER_PROMPT,
  getActiveUserPromptId,
  getUserPrompt,
  listUserPrompts,
} from '@/lib/ai/prompts/user-prompts'

export const dynamic = 'force-dynamic'

function ActiveBadge({ active }: { active: boolean }) {
  if (!active) return null
  return (
    <span className="rounded-full border border-primary/40 bg-primary/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-primary">
      Active
    </span>
  )
}

function Card({
  icon,
  title,
  right,
  children,
}: {
  icon: React.ReactNode
  title: string
  right?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="rounded-xl border bg-card">
      <div className="flex items-center gap-2 border-b px-4 py-3">
        <span className="text-accent-strong">{icon}</span>
        <p className="text-sm font-semibold text-foreground">{title}</p>
        <div className="ml-auto flex items-center gap-2">{right}</div>
      </div>
      {children}
    </div>
  )
}

export default function PromptsPage() {
  const activeSystem = getActiveSystemPromptId()
  const activeUser = getActiveUserPromptId()
  const systemPrompts = listSystemPrompts()
  const userPrompts = listUserPrompts()

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <Link
        href="/"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-accent-strong"
      >
        <ArrowLeft className="h-3.5 w-3.5" /> Back to chat
      </Link>
      <div className="mt-3 border-b pb-6">
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-accent-strong">Model integration</p>
        <h1 className="mt-2 font-display text-2xl font-semibold tracking-tight">Prompt library</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Every model request is built from three layers: an active <strong className="text-foreground">system prompt</strong> (persona and
          mission), the shared <strong className="text-foreground">output contract</strong> (JSON envelope and visual-block rules), and the live{' '}
          <strong className="text-foreground">dataset digest</strong> (grounding, rebuilt from data/ per request). The final user turn is
          rendered from the active <strong className="text-foreground">user prompt template</strong>.
        </p>
        <p className="mt-3 text-xs text-muted-foreground">
          Active selection: <code className="rounded bg-muted px-1 font-mono text-[11px]">AI_SYSTEM_PROMPT={activeSystem}</code> ·{' '}
          <code className="rounded bg-muted px-1 font-mono text-[11px]">AI_USER_PROMPT={activeUser}</code> — set in .env to switch.
        </p>
      </div>

      <div className="mt-6 space-y-5">
        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            System prompts ({systemPrompts.length})
          </h2>
          <div className="space-y-3">
            {systemPrompts.map((p) => (
              <Card
                key={p.id}
                icon={<Braces className="h-4 w-4" />}
                title={p.name}
                right={
                  <>
                    <span className="text-[11px] text-muted-foreground">
                      {p.id} · {p.version}
                    </span>
                    <ActiveBadge active={p.id === activeSystem} />
                    <CopyButton text={p.content} label={`Copy ${p.name} prompt`} />
                  </>
                }
              >
                <div className="px-4 pt-2">
                  <p className="text-xs leading-relaxed text-muted-foreground">{p.description}</p>
                  <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg border bg-muted/40 px-3 py-2.5 font-mono text-[11.5px] leading-relaxed text-foreground/90">
                    {p.content}
                  </pre>
                </div>
              </Card>
            ))}
          </div>
        </section>

        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            User prompt templates ({userPrompts.length})
          </h2>
          <div className="space-y-3">
            {userPrompts.map((p) => {
              const system = systemPrompts.find((s) => s.id === p.systemPromptId)
              return (
                <Card
                  key={p.id}
                  icon={<MessageSquareText className="h-4 w-4" />}
                  title={p.name}
                  right={
                    <>
                      <span className="text-[11px] text-muted-foreground">→ {system?.name ?? p.systemPromptId}</span>
                      <ActiveBadge active={p.id === activeUser} />
                      <CopyButton text={p.template} label={`Copy ${p.name} template`} />
                    </>
                  }
                >
                  <div className="px-4 pb-4 pt-2">
                    <p className="text-xs leading-relaxed text-muted-foreground">{p.description}</p>
                    <p className="mt-2 rounded-lg border bg-muted/40 px-3 py-2 font-mono text-[11.5px] text-foreground/90">
                      {p.template.split('\n').map((ln, i) => (
                        <span key={i}>
                          {ln}
                          {i < p.template.split('\n').length - 1 && <br />}
                        </span>
                      ))}
                    </p>
                  </div>
                </Card>
              )
            })}
          </div>
          <p className="mt-3 text-xs text-muted-foreground">
            Templates may reference <code className="rounded bg-muted px-1 font-mono text-[11px]">{'{{question}}'}</code>, replaced by the
            typed question at request time. Default system: {DEFAULT_SYSTEM_PROMPT} · default user template: {DEFAULT_USER_PROMPT}.
          </p>
        </section>

        <section>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Output contract (appended automatically)
          </h2>
          <Card icon={<Braces className="h-4 w-4" />} title="Shared transport contract" right={<CopyButton text={OUTPUT_CONTRACT} label="Copy output contract" />}>
            <pre className="max-h-56 overflow-y-auto whitespace-pre-wrap px-4 pb-4 pt-1 font-mono text-[11.5px] leading-relaxed text-foreground/80">
              {OUTPUT_CONTRACT}
            </pre>
          </Card>
        </section>
      </div>

      <p className="mt-8 text-center text-xs text-muted-foreground">
        {site.banner}
      </p>
    </div>
  )
}
