import Link from 'next/link'
import { Droplets } from 'lucide-react'
import { site } from '@/lib/site'

export function TopBar() {
  return (
    <header className="h-12 shrink-0 border-b border-border/70">
      <div className="mx-auto flex h-full max-w-5xl items-center justify-between px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Droplets className="h-3.5 w-3.5" />
          </span>
          <span className="truncate text-sm font-semibold tracking-tight">
            <span className="hidden sm:inline">{site.name}</span>
            <span className="sm:hidden">{site.shortName}</span>
          </span>
        </div>
        <nav className="flex shrink-0 items-center gap-3">
          <Link
            href="/prompts"
            className="text-xs font-medium text-muted-foreground transition-colors hover:text-accent-strong"
          >
            Prompt library
          </Link>
        <nav className="flex shrink-0 items-center gap-3">
          <Link
            href="/prompts"
            className="text-xs font-medium text-muted-foreground transition-colors hover:text-accent-strong"
          >
            Prompt library
          </Link>
          <Link
            href="/method"
            className="text-xs font-medium text-muted-foreground transition-colors hover:text-accent-strong"
          >
            Method &amp; sources
          </Link>
        </nav>
        </nav>
      </div>
    </header>
  )
}
