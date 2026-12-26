import { BookOpenIcon } from 'lucide-react'
import { useState } from 'react'
import { listCatalog } from '@/ui/catalog/catalog'
import { CapabilitiesCatalog } from '@/ui/catalog/CapabilitiesCatalog'
import { Button } from '@/ui/primitives/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/ui/primitives/tooltip'
import { ShellCanvas as Canvas, ShellProvider } from '@/ui/shell'
import { Toolbar, ToolbarExtrasContext } from '@/ui/Toolbar'
import { moduleRegistry } from './modules'

export default function App() {
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [catalog] = useState(() => listCatalog(moduleRegistry))
  const catalogToggle = (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button type="button" data-catalog-toggle="" variant={catalogOpen ? 'secondary' : 'outline'} size="icon-sm" aria-label="Capabilities" aria-expanded={catalogOpen} aria-controls="capabilities-catalog" onClick={() => setCatalogOpen((open) => !open)}>
          <BookOpenIcon aria-hidden="true" />
        </Button>
      </TooltipTrigger>
      <TooltipContent>Capabilities</TooltipContent>
    </Tooltip>
  )

  return (
    <ShellProvider>
      <div className="flex h-screen min-h-screen flex-col bg-background text-foreground">
        <ToolbarExtrasContext.Provider value={catalogToggle}>
          <Toolbar />
        </ToolbarExtrasContext.Provider>
        <main className="flex min-h-0 flex-1">
          <div className="min-w-0 flex-1"><Canvas /></div>
          {catalogOpen && (
            <div id="capabilities-catalog" className="fixed inset-y-0 right-0 z-40 w-80 max-w-full overflow-hidden border-l border-border bg-card shadow-2xl md:static md:z-auto md:w-80 md:shrink-0 md:shadow-none">
              <CapabilitiesCatalog entries={catalog} onClose={() => setCatalogOpen(false)} />
            </div>
          )}
        </main>
      </div>
    </ShellProvider>
  )
}
