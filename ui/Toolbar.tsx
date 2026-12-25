import { useContext } from 'react'
import { SHELL_PANELS, ShellContext } from '@/ui/shell'
const PANEL_BUTTON = 'shrink-0 rounded-md bg-secondary px-2 py-1 text-xs font-medium text-secondary-foreground ring-1 ring-border hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const PANEL_ACTIVE = 'bg-accent text-accent-foreground'
/** Slim single-row top toolbar shell preserving 0xDeck's header spacing, dimensions and brand
 * typography, with shell panel entry points when mounted inside the workspace integration shell. */
export function Toolbar() {
  const shell = useContext(ShellContext)
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2 md:flex-nowrap">
      {/* 0xDeck's brand row is 28px tall via its logo; the text-only brand keeps the same row height without adding a logo asset. */}
      <div className="flex h-7 min-w-0 grow shrink basis-auto items-center gap-2 pl-[5ch]">
        <h1 className="m-0 shrink-0 text-[0.95rem] font-semibold tracking-wide text-muted-foreground">0xViz</h1>
        {shell && <span data-shell-workspace="" className="min-w-0 truncate text-xs text-muted-foreground">{shell.workspace.name}</span>}
      </div>
      {shell && (
        <nav aria-label="Workspace panels" data-shell-toolbar="" className="flex flex-wrap items-center gap-1">
          {SHELL_PANELS.map(({ id, label }) => {
            const active = shell.panel === id
            return (
              <button key={id} type="button" data-shell-toggle={id} aria-pressed={active} aria-controls={`shell-panel-${id}`} className={`${PANEL_BUTTON} ${active ? PANEL_ACTIVE : ''}`} onClick={() => shell.setPanel(active ? null : id)}>
                {id === 'compatibility' && shell.incompatibleCount > 0 ? `${label} (${shell.incompatibleCount})` : label}
              </button>
            )
          })}
        </nav>
      )}
    </header>
  )
}
