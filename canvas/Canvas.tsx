import { ResponsiveGridLayout, useContainerWidth } from 'react-grid-layout'
import 'react-grid-layout/css/styles.css'
import './canvas.css'
import { BREAKPOINTS, COLS, COMPACTOR, MARGIN, ROW_HEIGHT } from './gridConfig'

export function Canvas() {
  const { width, containerRef, mounted } = useContainerWidth()

  return (
    <div ref={containerRef} className="h-full w-full">
      {mounted && width > 0 && (
        <ResponsiveGridLayout
          width={width}
          breakpoints={BREAKPOINTS}
          cols={COLS}
          rowHeight={ROW_HEIGHT}
          margin={MARGIN}
          compactor={COMPACTOR}
        >
          {null}
        </ResponsiveGridLayout>
      )}
    </div>
  )
}
