import { Canvas } from '@/canvas/Canvas'

export default function App() {
  return (
    <div className="flex h-screen min-h-screen flex-col bg-background text-foreground">
      <main className="min-h-0 flex-1">
        <Canvas />
      </main>
    </div>
  )
}
