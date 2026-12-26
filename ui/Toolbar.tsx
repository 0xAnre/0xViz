import { PaintbrushIcon } from 'lucide-react'
import { useContext, useState } from 'react'
import { appearanceController } from '@/ui/appearance'
import { AppearanceDialog } from '@/ui/appearance/AppearanceControls'
import { Button } from '@/ui/primitives/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from '@/ui/primitives/dropdown-menu'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/ui/primitives/tooltip'
import { SHELL_PANELS, ShellContext } from '@/ui/shell'
const PANEL_BUTTON = 'shrink-0 rounded-md bg-secondary px-2 py-1 text-xs font-medium text-secondary-foreground ring-1 ring-border hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring'
const PANEL_ACTIVE = 'bg-accent text-accent-foreground'
/** Stable focus-return target for the Appearance dialog; mirrors 0xDeck's header Appearance control. */
const APPEARANCE_TRIGGER_ID = 'header-appearance'
/** Toolbar entry order; Appearance opens its own header dropdown and dialog, not a left shell drawer. */
const TOOLBAR_PANEL_IDS = ['library', 'appearance', 'sharing', 'compatibility'] as const
/** Slim single-row top toolbar shell preserving 0xDeck's header spacing, dimensions and brand
 * typography, with shell panel entry points when mounted inside the workspace integration shell. */
export function Toolbar() {
  const shell = useContext(ShellContext)
  const [appearanceOpen, setAppearanceOpen] = useState(false)
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2 md:flex-nowrap">
      {/* 0xDeck's brand row is 28px tall via its logo; the text-only brand keeps the same row height without adding a logo asset. */}
      <div className="flex h-7 min-w-0 grow shrink basis-auto items-center gap-2 pl-[5ch]">
        <h1 className="m-0 shrink-0 text-[0.95rem] font-semibold tracking-wide text-muted-foreground">0xViz</h1>
        {shell && <span data-shell-workspace="" className="min-w-0 truncate text-xs text-muted-foreground">{shell.workspace.name}</span>}
      </div>
      {shell && (
        <nav aria-label="Workspace panels" data-shell-toolbar="" className="flex flex-wrap items-center gap-1">
          <TooltipProvider delayDuration={0}>
            {TOOLBAR_PANEL_IDS.map((id) => {
              if (id === 'appearance') {
                return (
                  <DropdownMenu key={id}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <DropdownMenuTrigger asChild>
                          <Button id={APPEARANCE_TRIGGER_ID} type="button" variant="outline" size="icon-sm" data-shell-toggle="appearance" aria-label="Appearance">
                            <PaintbrushIcon aria-hidden="true" />
                          </Button>
                        </DropdownMenuTrigger>
                      </TooltipTrigger>
                      <TooltipContent>Appearance</TooltipContent>
                    </Tooltip>
                    <DropdownMenuContent align="end" className="min-w-40">
                      <DropdownMenuGroup>
                        <DropdownMenuItem onSelect={() => setAppearanceOpen(true)}>Appearance settings</DropdownMenuItem>
                      </DropdownMenuGroup>
                    </DropdownMenuContent>
                  </DropdownMenu>
                )
              }
              const panel = SHELL_PANELS.find((entry) => entry.id === id)
              if (!panel) return null
              const active = shell.panel === panel.id
              return (
                <button key={id} type="button" data-shell-toggle={id} aria-pressed={active} aria-controls={`shell-panel-${id}`} className={`${PANEL_BUTTON} ${active ? PANEL_ACTIVE : ''}`} onClick={() => shell.setPanel(active ? null : id)}>
                  {id === 'compatibility' && shell.incompatibleCount > 0 ? `${panel.label} (${shell.incompatibleCount})` : panel.label}
                </button>
              )
            })}
            <AppearanceDialog open={appearanceOpen} onOpenChange={setAppearanceOpen} tools={shell.toolChoices} widgets={shell.widgetChoices} controller={appearanceController} returnFocusId={APPEARANCE_TRIGGER_ID} />
          </TooltipProvider>
        </nav>
      )}
    </header>
  )
}
