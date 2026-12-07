import { getBundle } from '@/lib/data/bundle'
import { modelConfig } from '@/lib/ai/client'
import { site } from '@/lib/site'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export const dynamic = 'force-dynamic'

function Block({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm leading-relaxed text-muted-foreground">{children}</CardContent>
    </Card>
  )
}

export default function MethodPage() {
  const bundle = getBundle()
  const cfg = modelConfig()
  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6">
      <div className="border-b pb-6">
        <h1 className="font-display text-2xl font-semibold tracking-tight">Method & sources</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          How the data was collected, how the analysis works, and what this prototype does not claim.
        </p>
      </div>
      <div className="mt-6 space-y-5">
        <Block title="What this tool does">
          <p>
            {site.org}&apos;s MVP tracks climate financing for water and sanitation projects serving Nairobi&apos;s
            informal settlements. The scraper captures project pages from public sources on scheduled days; each CSV
            in <code className="rounded bg-muted px-1 font-mono text-xs">data/</code> is one scrape run, and every
            row keeps its source URL and scrape date for provenance.
          </p>
        </Block>
        <Block title="Analysis mode">
          <p>
            {cfg
              ? `A fine-tuned model is configured (${cfg.model}) and answers questions grounded in the loaded dataset digest.`
              : site.ruleEngineLabel +
                ' is active: flags, findings and chat answers come from deterministic, explainable rules — the model endpoint will replace them once AI_MODEL and AI_API_KEY are set in .env.'}
          </p>
          <p>
            {site.ruleEngineDetail}
          </p>
        </Block>
        <Block title="Flag methodology">
          <p>The rules engine looks for patterns that merit a reporter&apos;s attention, always from published data:</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>ongoing projects with no public financing figure (transparency gap);</li>
            <li>the same source page captured on multiple scrape dates with differing figures;</li>
            <li>closed projects with no completion date or completion status published;</li>
            <li>financed projects with no community-reach (households/population) figures;</li>
            <li>high recorded climate exposure with no listed resilience or adaptation measure;</li>
            <li>possible classification errors inherited from the scraper mapping.</li>
          </ul>
          <p>
            Severity is a starting point for reporting, not a verdict: HIGH flags signal questions that must be asked
            of the funding agency or utility before anything is published.
          </p>
        </Block>
        <Block title="Loaded datasets">
          {bundle.dataset.files.length === 0 ? (
            <p>No CSV files in data/ yet.</p>
          ) : (
            bundle.dataset.files.map((f) => (
              <p key={f.fileName}>
                <span className="font-medium text-foreground">{f.fileName}</span> — {f.rows} rows, scraped{' '}
                {f.scrapedOn.join(', ') || 'date unknown'}.
              </p>
            ))
          )}
        </Block>
        <Block title="Limitations">
          <ul className="list-disc space-y-1 pl-5">
            <li>Sample datasets only — not for publication.</li>
            <li>Amounts are shown exactly as the source publishes them; currency follows each source page.</li>
            <li>“Not disclosed” means absent from the scraped page, not zero.</li>
            <li>Duplicate captures and changing figures are data signals — verify with the publisher before use.</li>
          </ul>
        </Block>
      </div>
    </div>
  )
}
