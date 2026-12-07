import type { APP_PAGES } from '@/components/app-shell'

// Holds each app page's place until that page is built in a later step.
export default function AppPagePlaceholder({ page }: { page: (typeof APP_PAGES)[number] }) {
  return (
    <div className="mx-auto max-w-6xl">
      <h1 className="font-heading text-4xl tracking-tight md:text-5xl">{page.label}</h1>
      <p className="mt-2 text-muted-foreground">{page.intro}</p>
      <div className="mt-8 grid min-h-72 place-items-center rounded-3xl border border-dashed bg-card p-8 text-center">
        <div>
          <page.icon className="mx-auto size-8 text-primary" />
          <p className="mt-4 font-medium">This page is coming next</p>
          <p className="mt-1 text-sm text-muted-foreground">The menu, sign in and themes already work.</p>
        </div>
      </div>
    </div>
  )
}
