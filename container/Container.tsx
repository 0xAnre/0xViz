import { XIcon } from 'lucide-react'
import { useMemo, type ReactNode } from 'react'
import type { Tool } from '@/contracts/index.ts'
import { CandlestickChartTool } from '@/tools/candlestick/CandlestickChartTool'
import { KpiCardTool } from '@/tools/kpi-card/KpiCardTool'
import { LiquidationsTableTool } from '@/tools/liquidations-table/LiquidationsTableTool'
import { TradesTableTool } from '@/tools/trades-table/TradesTableTool'
import { CompatibilityWarning } from '@/ui/compatibility'
import { devPreviewRequirements } from '@/ui/compatibility/devPreview'
import { Button } from '@/ui/primitives/button'
import type { WidgetConfig } from '@/workspace/core'
import { validateCompatibility, type ModuleRequirement } from '@/workspace/validation/validator'
import { WidgetRuntimeContext, widgetRuntimeIdentity, type WidgetRuntimeIdentity, type WidgetRuntimePatch } from './widgetRuntime'

/** Selector RGL uses to start a drag from the Header. */
export const CONTAINER_DRAG_HANDLE_CLASS = 'container-drag-handle'
/** Selector RGL cancels drags on: the close action must not start a drag. */
export const CONTAINER_CLOSE_CLASS = 'container-close'
/** Tools hosted by Container; Canvas's manual Tool choice creates a Container titled with the Tool's display name. */
export const HOSTED_TOOLS: readonly Tool[] = [TradesTableTool, KpiCardTool, CandlestickChartTool, LiquidationsTableTool]
/**
 * Tools whose static visual Header title stays hidden: their header menus/controls carry
 * identity while the section `aria-label` and the close button accessible name keep the
 * Container title. Plain Containers that do not resolve to a hosted Tool keep their title.
 */
export const HIDDEN_HEADER_TITLE_TOOL_IDS: readonly string[] = ['trades-table', 'kpi-card', 'candlestick-chart', 'liquidations-table']

export interface ContainerProps {
  id: string
  title: string
  onClose: (id: string) => void
  onInteract?: (id: string) => void
  /** Optional module requirements for the widget hosted in this Container. */
  requirements?: readonly ModuleRequirement[]
  /** Persisted WidgetConfig seed for the Tool hosted in this Container. */
  widget?: WidgetConfig
  /** Persists runtime WidgetConfig patches for this Container. */
  onWidgetUpdate?: (patch: WidgetRuntimePatch, identity?: WidgetRuntimeIdentity) => void
  children?: ReactNode
}

/**
 * Reusable Container frame: Header (title, drag area, close action) and Body.
 * Canvas owns placement and stacking; this component holds no layout state.
 */
export function Container({ id, title, onClose, onInteract, requirements, widget, onWidgetUpdate, children }: ContainerProps) {
  // DEV-only preview fixtures until workspace wiring supplies real requirements.
  const previewRequirements = import.meta.env.DEV && typeof window !== 'undefined'
    ? devPreviewRequirements(title, window.location.search)
    : undefined
  const effectiveRequirements = requirements ?? previewRequirements
  const report = effectiveRequirements?.length ? validateCompatibility({ modules: effectiveRequirements }) : null
  // Tool display names, or preset Container titles ending with the display name (`BTC Liquidations Table`, `BTC VWAP 15m · Candlestick Chart`).
  const tool = HOSTED_TOOLS.find((candidate) => title === candidate.identity.displayName || title === candidate.identity.id || title.endsWith(` ${candidate.identity.displayName}`))
  const ToolHeader = tool?.header, ToolBody = tool?.body
  // A hosted Tool's controls start at the header's left edge: no leading title slot, gap or max-width reservation.
  const showHeaderTitle = !tool || !HIDDEN_HEADER_TITLE_TOOL_IDS.includes(tool.identity.id)
  const identity = useMemo(() => widgetRuntimeIdentity(id, tool), [id, tool])
  const runtime = useMemo(() => ({ widget, update: (patch: WidgetRuntimePatch) => onWidgetUpdate?.(patch, identity) }), [widget, onWidgetUpdate, identity])

  return (
    <section
      aria-label={title}
      data-container-id={id}
      onPointerDownCapture={() => onInteract?.(id)}
      className="group/container flex h-full min-h-0 flex-col overflow-hidden rounded-lg bg-card text-xs/relaxed text-card-foreground ring-1 ring-foreground/10"
    >
      <WidgetRuntimeContext.Provider value={runtime}>
        <header
          className={`${CONTAINER_DRAG_HANDLE_CLASS} flex shrink-0 cursor-grab items-center gap-1.5 px-2 pb-1 pt-1.5 active:cursor-grabbing`}
        >
          {showHeaderTitle && <h2 title={title} className="min-w-0 max-w-[30%] shrink truncate font-heading text-xs font-semibold">{title}</h2>}
          {ToolHeader && <div className="flex min-w-0 flex-1 items-center"><ToolHeader instanceId={id} /></div>}
          <div className="ml-auto shrink-0">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              className={`${CONTAINER_CLOSE_CLASS} cursor-pointer opacity-0 transition-opacity focus-visible:opacity-100 group-hover/container:opacity-100`}
              aria-label={`Close ${title}`}
              onClick={() => onClose(id)}
            >
              <XIcon aria-hidden="true" />
            </Button>
          </div>
        </header>
        <div
          data-container-body=""
          className="min-h-0 flex-1 overflow-auto px-2 pb-2 pt-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {report && <CompatibilityWarning report={report} />}
          {children ?? (ToolBody ? <ToolBody instanceId={id} /> : null)}
        </div>
      </WidgetRuntimeContext.Provider>
    </section>
  )
}
