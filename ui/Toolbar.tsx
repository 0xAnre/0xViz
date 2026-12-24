/**
 * Slim single-row top toolbar shell, preserving 0xDeck's header spacing,
 * dimensions and brand typography. Controls join this bar only once their
 * features exist, so today it renders the 0xViz brand and nothing else.
 */
export function Toolbar() {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 px-3 py-2 md:flex-nowrap">
      {/* 0xDeck's brand row is 28px tall via its logo; the text-only brand
          keeps the same row height without adding a logo asset. */}
      <div className="flex h-7 min-w-0 grow shrink basis-auto items-center gap-2 pl-[5ch]">
        <h1 className="m-0 shrink-0 text-[0.95rem] font-semibold tracking-wide text-muted-foreground">
          0xViz
        </h1>
      </div>
    </header>
  )
}
