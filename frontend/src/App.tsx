import { Button } from '@/components/ui/button'

export default function App() {
  return (
    <main className="mx-auto flex min-h-svh max-w-3xl flex-col justify-center gap-6 p-8">
      <h1 className="font-heading text-6xl leading-none">
        Reach the right <em>founders</em>
      </h1>
      <p className="text-muted-foreground text-lg">
        Skeleton check: Instrument Serif heading, Inter body, Tailwind and shadcn button.
      </p>
      <Button className="w-fit">It works</Button>
    </main>
  )
}
