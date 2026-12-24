import { Canvas } from '@/canvas/Canvas'
import { Toolbar } from '@/ui/Toolbar'

export default function App() {
  return (
    <div className="flex h-screen min-h-screen flex-col bg-background text-foreground">
      <Toolbar />
      <main className="min-h-0 flex-1">
        <Canvas />
      </main>
    </div>
  )
}
