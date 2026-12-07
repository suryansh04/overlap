import { Component, lazy, type ComponentType, type ReactNode } from 'react'
import { Loader2 } from 'lucide-react'

const RELOADED_AT_KEY = 'overlap-reloaded-for-new-version'
const RELOAD_GUARD_MS = 10_000

// Each page's code is a separate file that changes name with every new version of the site. A tab opened
// before a new version asks for the old file, which no longer exists, so the page reloads once to get the new
// version. A second failure soon after is a real error, and CrashScreen shows it.
export function lazyPage<Props>(loadPage: () => Promise<{ default: ComponentType<Props> }>) {
  return lazy(() =>
    loadPage().catch((error: unknown) => {
      if (Date.now() - Number(sessionStorage.getItem(RELOADED_AT_KEY)) < RELOAD_GUARD_MS) throw error
      sessionStorage.setItem(RELOADED_AT_KEY, String(Date.now()))
      window.location.reload()
      // Keeps the loader on screen until the reload starts.
      return new Promise<never>(() => {})
    }),
  )
}

export function PageLoading() {
  return (
    <div className="grid min-h-[60svh] place-items-center text-muted-foreground" aria-label="Loading">
      <Loader2 className="size-6 animate-spin" />
    </div>
  )
}

// Without this, any error while showing a page leaves a blank white screen.
export class CrashScreen extends Component<{ children: ReactNode }, { hasCrashed: boolean }> {
  state = { hasCrashed: false }

  static getDerivedStateFromError() {
    return { hasCrashed: true }
  }

  render() {
    if (!this.state.hasCrashed) return this.props.children
    return (
      <div role="alert" className="grid min-h-svh place-items-center p-6 text-center">
        <div className="flex max-w-sm flex-col items-center gap-4">
          <p className="font-heading text-3xl tracking-tight">Something went wrong</p>
          <p className="text-sm text-muted-foreground">This page could not be shown. Reloading usually fixes it.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="h-10 rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground"
          >
            Reload
          </button>
        </div>
      </div>
    )
  }
}
