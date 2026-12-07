import { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'motion/react'
import {
  KanbanSquare,
  LayoutDashboard,
  LogOut,
  Mail,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ShieldCheck,
  Sun,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router'

import { Wordmark } from '@/components/brand'
import { useAppTheme, type AppTheme } from '@/hooks/use-app-theme'
import { useStoredState } from '@/hooks/use-stored-state'
import { useAuthSession } from '@/lib/auth-session'
import { supabase } from '@/lib/supabase'

type AppPage = { path: string; label: string; icon: LucideIcon; intro: string; menuGroup: string }

// The app's pages, in menu order. The menu, the top bar and the routes all read this list.
export const APP_PAGES: AppPage[] = [
  { path: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, menuGroup: 'Overview', intro: 'Drafts ready to send, emails sent and your activity.' },
  { path: '/people', label: 'People', icon: Users, menuGroup: 'Outreach', intro: 'Founders ranked by what you have in common.' },
  { path: '/messages', label: 'Messages', icon: Mail, menuGroup: 'Outreach', intro: 'Your drafts and sent emails, with the facts behind every line.' },
  { path: '/pipeline', label: 'Pipeline', icon: KanbanSquare, menuGroup: 'Outreach', intro: 'Everyone you wrote to, from contacted to meeting set.' },
  { path: '/settings', label: 'Settings', icon: Settings, menuGroup: 'Account', intro: 'Your email template and how your emails are sent.' },
]
const MENU_GROUPS = [...new Set(APP_PAGES.map((page) => page.menuGroup))]

// Menu rows look like Bionis: the current page is a white card that sits slightly above the grey sidebar.
const sidebarRowClass =
  'flex h-12 items-center gap-2.5 rounded-xl border border-transparent text-base tracking-tight whitespace-nowrap text-muted-foreground transition-colors hover:bg-sidebar-accent [&_svg]:size-5 [&_svg]:shrink-0'
// Collapsed, each row is a square icon button; open, it is a full-width row with its name.
const sidebarRowSizeClass = (isCollapsed: boolean) => (isCollapsed ? 'size-11 justify-center self-center' : 'w-full px-3')
const currentPageRowClass =
  'border-border! bg-background! font-medium text-foreground! shadow-[1px_2px_12px_rgba(158,158,158,0.08)] dark:border-transparent! dark:bg-sidebar-accent! dark:shadow-[1px_2px_12px_rgba(0,0,0,0.25)]'

// The theme is set here and not on the whole site, because the homepage and sign-in pages are always light.
// The layout follows Watermelon UI's Bionis dashboard.
type SidebarMode = 'expanded' | 'collapsed'
const isSidebarMode = (savedValue: string): savedValue is SidebarMode =>
  savedValue === 'expanded' || savedValue === 'collapsed'

export function AppShell() {
  const { theme, toggleTheme } = useAppTheme()
  // Laptops only: the sidebar can shrink to icons to give the page more room. We remember the choice.
  const [sidebarMode, setSidebarMode] = useStoredState('overlap-sidebar', isSidebarMode, () => 'expanded')
  const isSidebarCollapsed = sidebarMode === 'collapsed'
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false)
  const { pathname } = useLocation()

  // Picking a page in the phone menu should close it.
  useEffect(() => setIsMobileMenuOpen(false), [pathname])

  return (
    <div className={`${theme} min-h-svh bg-background text-foreground lg:flex`}>
      {/* data-lenis-prevent lets the mouse wheel scroll the menu itself; otherwise smooth scrolling takes the wheel. */}
      <aside
        data-lenis-prevent
        className={`hidden border-r bg-sidebar transition-[width] duration-300 ease-out lg:sticky lg:top-0 lg:flex lg:h-svh lg:shrink-0 ${
          isSidebarCollapsed ? 'lg:w-17' : 'lg:w-72.5'
        }`}
      >
        <SidebarContent
          theme={theme}
          onToggleTheme={toggleTheme}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapsed={() => setSidebarMode(isSidebarCollapsed ? 'expanded' : 'collapsed')}
        />
      </aside>

      <AnimatePresence>
        {isMobileMenuOpen && (
          <div className="fixed inset-0 z-40 lg:hidden">
            <motion.button
              type="button"
              aria-label="Close menu"
              onClick={() => setIsMobileMenuOpen(false)}
              className="absolute inset-0 bg-black/30"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            />
            <motion.aside
              data-lenis-prevent
              className="absolute inset-y-0 left-0 flex w-72.5 max-w-[85vw] bg-sidebar shadow-2xl"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 300 }}
            >
              <SidebarContent
                theme={theme}
                onToggleTheme={toggleTheme}
                isCollapsed={false}
                onClose={() => setIsMobileMenuOpen(false)}
              />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      <div className="min-w-0 flex-1">
        <TopBar onOpenMenu={() => setIsMobileMenuOpen(true)} />
        <main className="px-4 py-6 md:px-8 md:py-10">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

// The same menu on laptops (always shown, with a collapse button) and on phones (in the slide-out panel,
// with a close button).
function SidebarContent({
  theme,
  onToggleTheme,
  isCollapsed,
  onToggleCollapsed,
  onClose,
}: {
  theme: AppTheme
  onToggleTheme: () => void
  isCollapsed: boolean
  onToggleCollapsed?: () => void
  onClose?: () => void
}) {
  const rowClass = `${sidebarRowClass} ${sidebarRowSizeClass(isCollapsed)}`
  const themeLabel = theme === 'dark' ? 'Light mode' : 'Dark mode'
  const navigate = useNavigate()

  async function signOut() {
    await supabase.auth.signOut()
    navigate('/')
  }

  return (
    <div className="flex w-full min-w-0 flex-col text-sidebar-foreground">
      <div
        className={`flex h-16 shrink-0 items-center border-b md:h-20 ${isCollapsed ? 'justify-center' : 'justify-between px-5'}`}
      >
        {!isCollapsed && <Wordmark className="text-3xl text-sidebar-foreground" />}
        {onToggleCollapsed && (
          <button
            type="button"
            onClick={onToggleCollapsed}
            aria-label={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={isCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="grid size-10 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-sidebar-accent hover:text-sidebar-foreground"
          >
            {isCollapsed ? <PanelLeftOpen className="size-5" /> : <PanelLeftClose className="size-5" />}
          </button>
        )}
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="grid size-10 place-items-center rounded-lg transition-colors hover:bg-sidebar-accent"
          >
            <X className="size-5" />
          </button>
        )}
      </div>

      <nav className="flex flex-1 flex-col gap-4 overflow-y-auto px-3 py-4">
        {MENU_GROUPS.map((menuGroup) => (
          <div key={menuGroup} className="flex flex-col gap-2">
            {!isCollapsed && <p className="px-3 py-1 text-base tracking-tight text-muted-foreground">{menuGroup}</p>}
            {APP_PAGES.filter((page) => page.menuGroup === menuGroup).map((page) => (
              <NavLink
                key={page.path}
                to={page.path}
                title={isCollapsed ? page.label : undefined}
                className={({ isActive }) => `${rowClass} ${isActive ? currentPageRowClass : ''}`}
              >
                <page.icon />
                {!isCollapsed && page.label}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>

      <div className="flex flex-col gap-6 border-t px-3 py-3">
        {!isCollapsed && <DemoSafetyCard />}
        <div className="flex flex-col gap-2">
          <button type="button" onClick={onToggleTheme} title={isCollapsed ? themeLabel : undefined} className={rowClass}>
            {theme === 'dark' ? <Sun /> : <Moon />}
            {!isCollapsed && themeLabel}
          </button>
          <button type="button" onClick={signOut} title={isCollapsed ? 'Sign out' : undefined} className={rowClass}>
            <LogOut />
            {!isCollapsed && 'Sign out'}
          </button>
        </div>
      </div>
    </div>
  )
}

// Bionis has a promo card here. We use the spot to say the one thing every user must know.
function DemoSafetyCard() {
  return (
    <div className="flex flex-col gap-4 rounded-2xl border bg-[linear-gradient(347deg,var(--background)_47%,#4d8dff_306%)] p-4">
      <span className="grid size-9 place-items-center rounded-xl bg-primary text-primary-foreground">
        <ShieldCheck className="size-5" />
      </span>
      <div className="flex flex-col gap-1.5">
        <p className="font-semibold tracking-tight">Safe demo</p>
        <p className="text-sm tracking-tight text-muted-foreground">
          Every email goes only to your own inbox, never to a founder.
        </p>
      </div>
    </div>
  )
}

function TopBar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { pathname } = useLocation()
  const currentPage = APP_PAGES.find((page) => page.path === pathname) ?? APP_PAGES[0]

  return (
    <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b bg-background/90 px-4 backdrop-blur-md md:h-20 md:pr-8 md:pl-6">
      <div className="flex min-w-0 items-center gap-2">
        <button
          type="button"
          onClick={onOpenMenu}
          aria-label="Open menu"
          className="grid size-11 shrink-0 place-items-center rounded-lg transition-colors hover:bg-muted lg:hidden"
        >
          <Menu className="size-5" />
        </button>
        <div className="flex items-center gap-3">
          <currentPage.icon className="hidden size-5 shrink-0 md:block" />
          <p className="truncate text-lg font-medium">{currentPage.label}</p>
        </div>
      </div>
      <SignedInUser />
    </header>
  )
}

function SignedInUser() {
  const { session } = useAuthSession()
  const user = session?.user
  // Google gives a name and a photo; email sign-ups give the name typed on the sign-up form.
  const userName: string = user?.user_metadata.full_name ?? user?.email ?? ''
  const userPhotoUrl: string | undefined = user?.user_metadata.avatar_url

  return (
    <div className="flex min-w-0 items-center gap-2">
      {userPhotoUrl ? (
        <img src={userPhotoUrl} alt="" referrerPolicy="no-referrer" className="size-11 rounded-lg bg-muted object-cover" />
      ) : (
        <span className="grid size-11 shrink-0 place-items-center rounded-lg bg-accent text-base font-semibold text-accent-foreground">
          {userName.charAt(0).toUpperCase()}
        </span>
      )}
      <div className="hidden min-w-0 flex-col gap-1 md:flex">
        <span className="truncate text-base leading-none font-medium">{userName}</span>
        <span className="truncate text-sm leading-none text-muted-foreground">{user?.email}</span>
      </div>
    </div>
  )
}
