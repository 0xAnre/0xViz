import { BlocksIcon, BookOpenIcon, InfoIcon, LibraryIcon, PaintbrushIcon, PlusIcon, Share2Icon, TriangleAlertIcon } from 'lucide-react'
import { createContext, useContext, useState, type ReactNode } from 'react'
import { appendToolContainer } from '@/canvas/Canvas'
import { HOSTED_TOOLS } from '@/container/Container'
import type { Tool } from '@/contracts/index.ts'
import { ABOUT_TRIGGER_ID, AboutDialog } from '@/ui/about/AboutDialog'
import { appearanceController } from '@/ui/appearance'
import { AppearanceDialog } from '@/ui/appearance/AppearanceControls'
import { Button } from '@/ui/primitives/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger } from '@/ui/primitives/dropdown-menu'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/ui/primitives/tooltip'
import { SHELL_PANELS, ShellContext, type ShellPanel } from '@/ui/shell'
import { ScreenNavigation, WorkspaceHeaderControls } from '@/ui/workspace-navigation'

const PANEL_ICONS: Record<ShellPanel, typeof BookOpenIcon> = {
  library: LibraryIcon,
  sharing: Share2Icon,
  compatibility: TriangleAlertIcon,
}

/** Stable focus-return target for the Appearance dialog; mirrors 0xDeck's header Appearance control. */
const APPEARANCE_TRIGGER_ID = 'header-appearance'
/** Toolbar entry order; Appearance opens its own header dropdown and dialog, not a left shell drawer. */
const TOOLBAR_PANEL_IDS = ['library', 'appearance', 'sharing', 'compatibility'] as const

/** Header slot for app-level controls (the Capabilities catalog toggle) rendered inside the toolbar group. */
export const ToolbarExtrasContext = createContext<ReactNode>(null)

/** 0xDeck-style slim 44px header: inline 0xViz mark/brand, workspace switcher and right-side Screen/panel controls. */
export function Toolbar() {
  const shell = useContext(ShellContext)
  const extras = useContext(ToolbarExtrasContext)
  const [appearanceOpen, setAppearanceOpen] = useState(false)
  const [aboutOpen, setAboutOpen] = useState(false)
  const screen = shell ? shell.controller.activeWorkspace.screens[shell.controller.activeScreenIndex] : undefined
  const addWidget = (tool: Tool) => {
    if (!shell || !screen) return
    const { controller } = shell
    controller.updateScreenLayout(
      controller.activeWorkspaceId,
      controller.activeScreenIndex,
      appendToolContainer(screen.layout, tool),
    )
  }
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2 md:flex-nowrap">
      <div className="flex min-w-0 grow shrink basis-auto items-center gap-2 pl-[5ch]">
        <svg viewBox="0 0 28 28" className="block h-7 w-7 shrink-0 text-foreground" aria-hidden="true">
          <rect x="0.75" y="0.75" width="26.5" height="26.5" rx="6" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M7.5 8.5 14 20l6.5-11.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="20.5" cy="8.5" r="1.6" fill="currentColor" />
        </svg>
        <h1 className="m-0 shrink-0 text-[0.95rem] font-semibold tracking-wide text-muted-foreground">0xViz</h1>
        {shell && <WorkspaceHeaderControls key={shell.workspace.id} controller={shell.controller} workspace={shell.workspace} />}
      </div>
      {(shell || extras) && (
        <div className="ml-auto flex min-w-0 shrink flex-wrap items-center justify-end gap-2 md:shrink-0">
          {shell && (
            <>
              <ScreenNavigation controller={shell.controller} />
              <DropdownMenu>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <DropdownMenuTrigger asChild>
                      <Button type="button" variant="outline" size="icon-sm" aria-label="Add widget">
                        <BlocksIcon aria-hidden="true" />
                      </Button>
                    </DropdownMenuTrigger>
                  </TooltipTrigger>
                  <TooltipContent>{`Add widget (${screen?.layout.containers.length ?? 0} open)`}</TooltipContent>
                </Tooltip>
                <DropdownMenuContent align="end" className="min-w-40">
                  <DropdownMenuGroup>
                    {HOSTED_TOOLS.map((tool) => (
                      <DropdownMenuItem key={tool.identity.id} onSelect={() => addWidget(tool)}>
                        <PlusIcon aria-hidden="true" />{tool.identity.displayName}
                      </DropdownMenuItem>
                    ))}
                  </DropdownMenuGroup>
                </DropdownMenuContent>
              </DropdownMenu>
              <nav aria-label="Workspace panels" data-shell-toolbar="" className="flex items-center gap-1">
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
                  const Icon = PANEL_ICONS[panel.id]
                  const text = id === 'compatibility' && shell.incompatibleCount > 0 ? `${panel.label} (${shell.incompatibleCount})` : panel.label
                  return (
                    <Tooltip key={id}>
                      <TooltipTrigger asChild>
                        <Button key={id} type="button" data-shell-toggle={id} aria-pressed={active} aria-controls={`shell-panel-${id}`} aria-label={text} variant={active ? 'secondary' : 'outline'} size="icon-sm" onClick={() => shell.setPanel(active ? null : id)}>
                          <Icon aria-hidden="true" />
                        </Button>
                      </TooltipTrigger>
                      <TooltipContent>{text}</TooltipContent>
                    </Tooltip>
                  )
                })}
              </nav>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button id={ABOUT_TRIGGER_ID} type="button" variant="outline" size="icon-sm" aria-label="About 0xViz" aria-haspopup="dialog" aria-expanded={aboutOpen} data-shell-about="" onClick={() => setAboutOpen(true)}>
                    <InfoIcon aria-hidden="true" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>About</TooltipContent>
              </Tooltip>
              <AboutDialog open={aboutOpen} onOpenChange={setAboutOpen} returnFocusId={ABOUT_TRIGGER_ID} />
              <AppearanceDialog open={appearanceOpen} onOpenChange={setAppearanceOpen} tools={shell.toolChoices} widgets={shell.widgetChoices} controller={appearanceController} returnFocusId={APPEARANCE_TRIGGER_ID} />
            </>
          )}
          {extras}
        </div>
      )}
    </header>
  )
}
