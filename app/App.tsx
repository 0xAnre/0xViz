import { useState } from 'react'
import { Toolbar } from '@/ui/Toolbar'
import { ShellCanvas as Canvas, ShellProvider } from '@/ui/shell'
import { CapabilitiesCatalog } from '@/ui/catalog/CapabilitiesCatalog'
import { listCatalog } from '@/ui/catalog/catalog'
import { moduleRegistry } from './modules'

export default function App() {
  const [catalogOpen, setCatalogOpen] = useState(false)
  const [catalog] = useState(() => listCatalog(moduleRegistry))

  return (
    <ShellProvider>
      <div className="flex h-screen min-h-screen flex-col bg-background text-foreground">
        <div className="flex items-center gap-2 pr-3">
          <div className="min-w-0 flex-1"><Toolbar /></div>
          <button
            type="button"
            data-catalog-toggle=""
            className="shrink-0 rounded-md bg-secondary px-2.5 py-1 text-xs font-medium text-secondary-foreground ring-1 ring-border hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            aria-expanded={catalogOpen}
            aria-controls="capabilities-catalog"
            onClick={() => setCatalogOpen((open) => !open)}
          >
            {catalogOpen ? 'Hide catalog' : 'Capabilities'}
          </button>
        </div>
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
