import { Button } from '@/ui/primitives/button'
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/ui/primitives/dialog'

/** Stable focus-return target for the About dialog (24px info trigger in the Toolbar). */
export const ABOUT_TRIGGER_ID = 'header-about'
/** TradingView Lightweight Charts homepage; matches the link in THIRD_PARTY_NOTICES.md. */
export const TRADINGVIEW_URL = 'https://www.tradingview.com/'
/** Exact TradingView Lightweight Charts NOTICE attribution preserved in THIRD_PARTY_NOTICES.md (Apache-2.0). */
export const LIGHTWEIGHT_CHARTS_NOTICE = 'TradingView Lightweight Charts\u2122\nCopyright (\u0441) 2025 TradingView, Inc. https://www.tradingview.com/'
export const NOTICE_DOCUMENTS = [
  { fileName: 'THIRD_PARTY_NOTICES.md', label: 'Third-party notices' },
  { fileName: 'LICENSE', label: 'License' },
] as const
export type NoticeDocument = (typeof NOTICE_DOCUMENTS)[number]['fileName']

/** Base-path-safe URL for a notice document emitted beside the built app, so production and hosted previews both resolve. */
export function noticeDocumentUrl(fileName: NoticeDocument, baseUrl: string = import.meta.env.BASE_URL): string {
  const prefix = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
  return `${prefix}${fileName}`
}

export interface AboutNoticeProps { readonly baseUrl?: string }
/** Attribution and legal-notice content: exact Lightweight Charts NOTICE text, external link and published notice/license links. */
export function AboutNotice({ baseUrl }: AboutNoticeProps = {}) {
  return (
    <div data-about-notice="" className="flex flex-col gap-2">
      <p data-about-attribution="" className="whitespace-pre-line rounded-md bg-muted/50 p-2 font-medium">{LIGHTWEIGHT_CHARTS_NOTICE}</p>
      <p className="text-muted-foreground">
        Charts are rendered with{' '}
        <a href={TRADINGVIEW_URL} target="_blank" rel="noopener noreferrer" className="underline underline-offset-3 hover:text-foreground">TradingView Lightweight Charts</a>
        {' '}(Apache-2.0). The full attribution and license texts are published in{' '}
        <a data-about-document="THIRD_PARTY_NOTICES.md" href={noticeDocumentUrl('THIRD_PARTY_NOTICES.md', baseUrl)} target="_blank" rel="noopener noreferrer" className="underline underline-offset-3 hover:text-foreground">THIRD_PARTY_NOTICES.md</a>
        {' '}and{' '}
        <a data-about-document="LICENSE" href={noticeDocumentUrl('LICENSE', baseUrl)} target="_blank" rel="noopener noreferrer" className="underline underline-offset-3 hover:text-foreground">LICENSE</a>.
      </p>
    </div>
  )
}

export interface AboutDialogProps { readonly open: boolean; readonly onOpenChange: (open: boolean) => void; readonly returnFocusId?: string }
/** Accessible F0 About dialog: named by its title, described by its summary, closable with its buttons or Escape and returning focus to the Toolbar trigger. */
export function AboutDialog({ open, onOpenChange, returnFocusId = ABOUT_TRIGGER_ID }: AboutDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        data-about-dialog=""
        className="flex max-h-[calc(100dvh-2rem)] flex-col gap-3 overflow-hidden sm:max-w-md"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          if (returnFocusId) document.getElementById(returnFocusId)?.focus()
        }}
      >
        <DialogHeader className="shrink-0 pr-8">
          <DialogTitle>About 0xViz</DialogTitle>
          <DialogDescription>Browser-first, open-source workspace for crypto market data. Chart rendering credits and legal notices are listed here.</DialogDescription>
        </DialogHeader>
        <div data-about-dialog-body="" className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain pr-1">
          <AboutNotice />
        </div>
        <DialogFooter className="shrink-0">
          <DialogClose asChild>
            <Button variant="outline">Close</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
