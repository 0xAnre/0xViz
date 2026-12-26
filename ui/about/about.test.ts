/** Deterministic About/attribution checks: `node ui/about/about.test.ts`. */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const render = (component: any, props: any = {}): string => renderToStaticMarkup(createElement(component, props))

const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' })
try {
  const about = await server.ssrLoadModule('/ui/about/AboutDialog.tsx')
  const notices = String((await server.ssrLoadModule('/THIRD_PARTY_NOTICES.md?raw')).default)
  const license = String((await server.ssrLoadModule('/LICENSE?raw')).default)
  const aboutSource = String((await server.ssrLoadModule('/ui/about/AboutDialog.tsx?raw')).default)
  const toolbarSource = String((await server.ssrLoadModule('/ui/Toolbar.tsx?raw')).default)
  const dialogSource = String((await server.ssrLoadModule('/ui/primitives/dialog.tsx?raw')).default)

  // The accessible About dialog preserves the exact Lightweight Charts NOTICE text and its external link.
  const noticeLines = notices.split('\n')
  const noticeIndex = noticeLines.findIndex((line: string) => line.startsWith('TradingView Lightweight Charts'))
  const noticeText = noticeLines.slice(noticeIndex, noticeIndex + 2).join('\n')
  check(noticeIndex >= 0 && noticeText === about.LIGHTWEIGHT_CHARTS_NOTICE, 'Lightweight Charts NOTICE constant matches THIRD_PARTY_NOTICES.md verbatim')
  check(about.LIGHTWEIGHT_CHARTS_NOTICE.includes('TradingView Lightweight Charts\u2122') && about.LIGHTWEIGHT_CHARTS_NOTICE.includes('Copyright (\u0441) 2025 TradingView, Inc. https://www.tradingview.com/'), 'NOTICE keeps the trademark and copyright notice text exactly')
  check(notices.includes(`[TradingView](${about.TRADINGVIEW_URL})`) && about.TRADINGVIEW_URL === 'https://www.tradingview.com/', 'About external link matches the TradingView link recorded in THIRD_PARTY_NOTICES.md')
  check(notices.length > 0 && license.startsWith('MIT No Attribution'), 'published notice and license documents stay present and unchanged')

  const html = render(about.AboutNotice)
  check(html.includes(about.LIGHTWEIGHT_CHARTS_NOTICE), 'About renders the exact required NOTICE text')
  check(html.includes('href="https://www.tradingview.com/"') && html.includes('target="_blank"') && html.includes('rel="noopener noreferrer"'), 'About renders the external TradingView link safely')
  check(html.includes('href="/THIRD_PARTY_NOTICES.md"') && html.includes('href="/LICENSE"'), 'About links to the published notice and license documents under the app base path')

  // Base-path-safe document URLs for production ('/'), hosted previews and future sub-path deployments.
  check(about.noticeDocumentUrl('THIRD_PARTY_NOTICES.md') === '/THIRD_PARTY_NOTICES.md' && about.noticeDocumentUrl('LICENSE') === '/LICENSE', 'default notice document URLs resolve from the site root')
  check(about.noticeDocumentUrl('THIRD_PARTY_NOTICES.md', '/0xviz-previews/pr-165/abc123/') === '/0xviz-previews/pr-165/abc123/THIRD_PARTY_NOTICES.md' && about.noticeDocumentUrl('LICENSE', '/0xviz-previews/pr-165/abc123') === '/0xviz-previews/pr-165/abc123/LICENSE', 'notice document URLs stay base-path-safe for hosted previews with or without a trailing slash')
  const previewHtml = render(about.AboutNotice, { baseUrl: '/0xviz-previews/pr-165/abc123/' })
  check(previewHtml.includes('href="/0xviz-previews/pr-165/abc123/THIRD_PARTY_NOTICES.md"') && previewHtml.includes('href="/0xviz-previews/pr-165/abc123/LICENSE"') && !previewHtml.includes('href="/THIRD_PARTY_NOTICES.md"'), 'hosted preview About links point at the isolated preview artifact, not the production root')

  // Accessible dialog contract: named, described, closable, Escape via Radix Dialog and focus return to the trigger.
  check(aboutSource.includes("from '@/ui/primitives/dialog'") && aboutSource.includes('<Dialog open={open} onOpenChange={onOpenChange}>') && aboutSource.includes('<DialogTitle>About 0xViz</DialogTitle>') && aboutSource.includes('<DialogDescription>'), 'About dialog is a controlled F0 Dialog named and described through DialogTitle and DialogDescription')
  check(aboutSource.includes('<DialogClose asChild>') && aboutSource.includes('<Button variant=\"outline\">Close</Button>') && dialogSource.includes('DialogPrimitive.Close') && dialogSource.includes('sr-only\">Close'), 'About dialog closes through its explicit Close button and the F0 dialog close control')
  check(aboutSource.includes('onCloseAutoFocus') && aboutSource.includes('event.preventDefault()') && aboutSource.includes('document.getElementById(returnFocusId)?.focus()') && aboutSource.includes('returnFocusId = ABOUT_TRIGGER_ID'), 'About dialog returns focus to the Toolbar trigger when it closes')
  check(dialogSource.includes("import { Dialog as DialogPrimitive } from 'radix-ui'") && aboutSource.includes('DialogPrimitive') === false, 'About dialog relies on the F0 Radix Dialog primitive for role, aria-modal, labelling and Escape dismissal')

  // Toolbar trigger: 24px F0 Button + Tooltip opening the About dialog, focus return wired to its id.
  check(about.ABOUT_TRIGGER_ID === 'header-about', 'About dialog exports a stable focus-return trigger id')
  check(toolbarSource.includes('InfoIcon') && toolbarSource.includes("from '@/ui/about/AboutDialog'") && toolbarSource.includes('id={ABOUT_TRIGGER_ID}') && toolbarSource.includes('variant=\"outline\" size=\"icon-sm\"') && toolbarSource.includes('aria-label=\"About 0xViz\"') && toolbarSource.includes('aria-haspopup=\"dialog\"') && toolbarSource.includes('aria-expanded={aboutOpen}'), 'Toolbar renders a 24px accessible info trigger for About')
  check(toolbarSource.includes('<TooltipContent>About</TooltipContent>') && toolbarSource.includes('<AboutDialog open={aboutOpen} onOpenChange={setAboutOpen} returnFocusId={ABOUT_TRIGGER_ID} />') && toolbarSource.includes('const [aboutOpen, setAboutOpen] = useState(false)'), 'Toolbar tooltip labels the About trigger and mounts the controlled dialog with focus return')
} finally {
  await server.close()
}
console.log(`PASS: about dialog checks (${checks} assertions)`)
