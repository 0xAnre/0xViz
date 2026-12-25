/** Deterministic Wallet Picker checks: `node ui/wallet-picker/walletPicker.test.ts`. */
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { createServer } from 'vite'
type Selection = { venue: string; address: string }; type Validation = { ok: boolean; code: string; address?: string; message: string }
type Status = { kind: string; message: string }; type State = { venue: string; addressInput: string; selection: Selection | null; validation: Validation | null; status: Status }
type ActionResult = { ok: boolean; selection: Selection | null; message: string }; type StorageLike = { getItem(key: string): string | null; setItem(key: string, value: string): void }
type Controller = { getState(): State; subscribe(listener: () => void): () => void; setVenue(venue: string): void; setAddress(value: string): void; save(): ActionResult; clear(): ActionResult; reload(): Selection | null }
type ControllerOptions = { storage?: StorageLike | null; onChange?: (selection: Selection | null) => void }
type PickerProps = { controller?: Controller; storage?: StorageLike | null; onChange?: (selection: Selection | null) => void }
let checks = 0; function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
const equal = (actual: unknown, expected: unknown, message: string): void => check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`), same = (actual: unknown, expected: unknown, message: string): void => equal(JSON.stringify(actual), JSON.stringify(expected), message)
const ADDRESS = '0x000000000000000000000000000000000000dEaD', SECRET = 'secret-fixture-123', PRIVATE_KEY = `0x${'1'.repeat(64)}`, UPPER_KEY = `0X${'aB'.repeat(32)}`, PHRASE = 'abandon ability able about above absent absorb abstract absurd abuse access accident', PHRASE24 = Array(24).fill('abandon').join(' ')
const INTL_PHRASES = ['çığ ölçü şölen güneş ışık üzüm ördek çay gibi şarkı güzel öğle', 'あか あお あさ あき あね あめ あら あれ いえ いか いき いけ', '的 一 是 了 我 不 人 在 有 他 这 个 上 们 来 到 时 大 地 为 子 中 你 说', Array(24).fill('가나다').join('\u3000'), 'كتاب قلم بيت شمس قمر نهر جبل بحر ورد نار ماء هواء']
class MemoryStorage implements StorageLike { readonly values = new Map<string, string>(); getItem(key: string): string | null { return this.values.get(key) ?? null }; setItem(key: string, value: string): void { this.values.set(key, value) } }
class FailingClearStorage extends MemoryStorage { failClear = false; setItem(key: string, value: string): void { if (this.failClear && value === '') throw new Error('clear blocked'); super.setItem(key, value) } }
const blocked: StorageLike = { getItem(): string | null { throw new Error('read blocked') }, setItem(): void { throw new Error('write blocked') } }
const inputTag = (html: string, marker: string): string => html.match(new RegExp(`<input[^>]*${marker}[^>]*>`))?.[0] ?? '', buttonTag = (html: string, marker: string): string => html.match(new RegExp(`<button[^>]*${marker}[^>]*>`))?.[0] ?? ''
const server = await createServer({ server: { middlewareMode: true, hmr: false, watch: null }, appType: 'custom', logLevel: 'error' })
try {
  const mod = await server.ssrLoadModule('/ui/wallet-picker/controller.ts') as Record<string, unknown>
  const wallets = await server.ssrLoadModule('/workspace/wallets/index.ts') as Record<string, unknown>
  const appearance = await server.ssrLoadModule('/workspace/appearance/index.ts') as Record<string, unknown>
  const component = await server.ssrLoadModule('/ui/wallet-picker/WalletPicker.tsx') as Record<string, unknown>
  const validate = mod.validateWalletAddress as (value: unknown) => Validation
  const createController = mod.createWalletPickerController as (options?: ControllerOptions) => Controller
  const venueOptions = mod.WALLET_VENUE_OPTIONS as readonly { id: string; label: string }[]
  const isVenue = mod.isTrackedWalletVenue as (value: unknown) => boolean
  const venueLabel = mod.walletVenueLabel as (venue: string) => string
  const WalletPicker = component.WalletPicker as (props: PickerProps) => unknown
  const render = (props: PickerProps): string => renderToStaticMarkup(createElement(WalletPicker as any, props))
  const KEY = wallets.WALLET_SELECTION_STORAGE_KEY as string, WALLET_VERSION = wallets.WALLET_SELECTION_VERSION as number
  const loadStored = wallets.loadWalletSelection as (storage: StorageLike | null) => Selection | null
  const themeIds = appearance.THEME_IDS as readonly string[]
  const raw = async (path: string): Promise<string> => String(((await server.ssrLoadModule(`${path}?raw`)) as { default?: unknown }).default)
  const componentSource = await raw('/ui/wallet-picker/WalletPicker.tsx'), controllerSource = await raw('/ui/wallet-picker/controller.ts')
  const previewSource = await raw('/ui/wallet-picker/preview.html'), indexSource = await raw('/ui/wallet-picker/index.ts')
  // Venue options and public-address validation.
  equal(venueOptions.map((option) => `${option.id}:${option.label}`).join(','), 'hyperliquid:Hyperliquid,lighter:Lighter', 'venue options are Hyperliquid and Lighter')
  check(isVenue('hyperliquid') && isVenue('lighter') && !isVenue('bybit') && !isVenue(0), 'only supported venues are accepted')
  equal(venueLabel('hyperliquid') + '/' + venueLabel('lighter'), 'Hyperliquid/Lighter', 'venue labels are human readable')
  same(validate(`  ${ADDRESS}  `), { ok: true, code: 'valid', address: ADDRESS, message: 'Valid public wallet address.' }, 'public address is trimmed and validated with the shared rule')
  check(['', '   ', undefined, 42].every((value) => validate(value).code === 'empty' && !validate(value).ok), 'empty and non-string input ask for a public wallet address')
  for (const bad of ['0x1234', `0x${'g'.repeat(40)}`, '1'.repeat(40), `${ADDRESS}0`, '0x0000 0000', 'https://example.com/address/0x1234', 'abandon ability able about above absent absorb abstract absurd abuse access']) {
    const result = validate(bad)
    check(!result.ok && result.code === 'invalid' && result.message.includes('0x followed by 40 hexadecimal characters') && !result.message.includes(bad), `malformed address is rejected without echo: ${bad}`)
  }
  for (const secret of [PRIVATE_KEY, '2'.repeat(64), UPPER_KEY]) {
    const result = validate(secret)
    check(!result.ok && result.code === 'private-key' && result.message.includes('Private keys are rejected') && !result.message.includes(secret), 'private keys, including case-insensitive 0X+64hex, are rejected without leaking the value')
  }
  for (const credential of [`apiKey=${SECRET}`, `{"apiKey":"${SECRET}"}`, `seed: ${SECRET}`, `password=hunter2`, `mnemonic abandon ability`, `${ADDRESS} apiKey=${SECRET}`]) {
    const result = validate(credential)
    check(!result.ok && result.code === 'credential' && result.message.includes('Credentials are rejected') && !result.message.includes(SECRET) && !result.message.includes('hunter2'), 'credentials are rejected without leaking the value')
  }
  for (const phrase of [PHRASE, PHRASE24, ...INTL_PHRASES]) {
    const mnemonic = validate(phrase)
    check(!mnemonic.ok && mnemonic.code === 'credential' && mnemonic.message.includes('Credentials are rejected') && !mnemonic.message.includes(phrase) && !mnemonic.message.includes(phrase.split(/\s+/)[0]), 'bare 12/24-word recovery phrases in any script are rejected as credential secrets without echo')
  }
  // Save, trim, persist, reload, venue switching and clear through workspace/wallets.
  const memory = new MemoryStorage(), events: (Selection | null)[] = []
  const controller = createController({ storage: memory, onChange: (selection) => events.push(selection) })
  same({ venue: controller.getState().venue, input: controller.getState().addressInput, selection: controller.getState().selection, validation: controller.getState().validation, status: controller.getState().status }, { venue: 'hyperliquid', input: '', selection: null, validation: null, status: { kind: 'idle', message: '' } }, 'a fresh controller starts with the default venue and no saved wallet')
  controller.setAddress('   ')
  let result = controller.save()
  check(!result.ok && controller.getState().validation?.code === 'empty' && controller.getState().status.kind === 'error' && events.length === 0, 'saving an empty address reports an error and leaves the selection unchanged')
  controller.setVenue('bybit')
  equal(controller.getState().venue, 'hyperliquid', 'unsupported venues are ignored by the controller')
  controller.setVenue('lighter')
  controller.setAddress(`  ${ADDRESS}  `)
  result = controller.save()
  check(result.ok && result.selection?.venue === 'lighter' && result.selection.address === ADDRESS, 'a valid trimmed public address saves for the selected venue')
  same(controller.getState().selection, { venue: 'lighter', address: ADDRESS }, 'saved selection is held in state')
  equal(controller.getState().addressInput, ADDRESS, 'saved input is normalised to the trimmed address')
  equal(controller.getState().validation?.code, 'valid', 'successful save reports valid address')
  equal(controller.getState().status.kind, 'saved', 'successful save reports saved status')
  same(events, [{ venue: 'lighter', address: ADDRESS }], 'save invokes the selection callback once with the public selection')
  same(JSON.parse(memory.getItem(KEY) as string), { version: WALLET_VERSION, venue: 'lighter', address: ADDRESS }, 'workspace/wallets envelope carries only version, venue and public address')
  check(memory.values.size === 1 && loadStored(memory) !== null && loadStored(memory)?.venue === 'lighter', 'selection persists once through the shared workspace/wallets storage key')
  const reloaded = createController({ storage: memory })
  same({ venue: reloaded.getState().venue, input: reloaded.getState().addressInput, selection: reloaded.getState().selection, status: reloaded.getState().status.kind }, { venue: 'lighter', input: ADDRESS, selection: { venue: 'lighter', address: ADDRESS }, status: 'saved' }, 'a new controller reloads the persisted selection and venue')
  memory.setItem(KEY, '')
  equal(controller.reload(), null, 'reload returns null after an external clear')
  check(controller.getState().selection === null && controller.getState().status.kind === 'idle' && controller.getState().status.message === 'No saved wallet selection.', 'reload reflects an empty stored selection')
  const other = createController({ storage: memory })
  other.setVenue('hyperliquid'); other.setAddress(ADDRESS); other.save()
  same(controller.reload(), { venue: 'hyperliquid', address: ADDRESS }, 'reload picks up an externally saved selection')
  equal(controller.getState().venue, 'hyperliquid', 'reload synchronises the venue draft with the stored selection')
  memory.setItem(KEY, '{"version":1,"venue":"hyperliquid","address":"0x000000000000000000000000000000000000dEaD","apiKey":"secret"}')
  equal(createController({ storage: memory }).getState().selection, null, 'credential-carrying stored payloads are rejected on load')
  memory.setItem(KEY, 'not json')
  equal(createController({ storage: memory }).getState().selection, null, 'malformed stored payloads are ignored without throwing')
  const clearMemory = new MemoryStorage(), clearEvents: (Selection | null)[] = []
  const clearController = createController({ storage: clearMemory, onChange: (selection) => clearEvents.push(selection) })
  clearController.setVenue('lighter'); clearController.setAddress(ADDRESS); clearController.save()
  result = clearController.clear()
  check(result.ok && result.selection === null, 'clear succeeds and returns no selection')
  same({ selection: clearController.getState().selection, input: clearController.getState().addressInput, validation: clearController.getState().validation, status: clearController.getState().status.kind }, { selection: null, input: '', validation: null, status: 'cleared' }, 'clear resets selection, input, validation and status')
  check(clearMemory.getItem(KEY) === '' && loadStored(clearMemory) === null && clearEvents.at(-1) === null, 'clear writes an empty value through workspace/wallets and invokes the callback with null')
  const failClearMemory = new FailingClearStorage(), failClearEvents: (Selection | null)[] = []
  const failClearController = createController({ storage: failClearMemory, onChange: (selection) => failClearEvents.push(selection) })
  failClearController.setVenue('lighter'); failClearController.setAddress(ADDRESS); result = failClearController.save()
  check(result.ok && failClearEvents.length === 1, 'setup: a wallet persists before a later clear failure')
  failClearMemory.failClear = true
  result = failClearController.clear()
  const failedState = failClearController.getState()
  check(!result.ok && result.selection?.address === ADDRESS && result.message.includes('could not be cleared') && !result.message.includes(ADDRESS) && failedState.status.kind === 'error' && failedState.status.message.includes('local storage is unavailable') && !failedState.status.message.includes(ADDRESS), 'failed persistent clear returns a non-echoing error and does not publish success')
  same({ selection: failedState.selection, input: failedState.addressInput, validation: failedState.validation?.code, status: failedState.status.kind }, { selection: { venue: 'lighter', address: ADDRESS }, input: ADDRESS, validation: 'valid', status: 'error' }, 'failed clear preserves the current selection, input and validation in memory')
  check(failClearEvents.length === 1 && failClearMemory.getItem(KEY) !== '' && createController({ storage: failClearMemory }).getState().selection?.address === ADDRESS, 'failed clear does not invoke onChange(null) and the persisted wallet still reloads')
  // Rejected credentials and private keys are never stored, echoed or exposed in state.
  const secretMemory = new MemoryStorage(), secretEvents: (Selection | null)[] = []
  const secretController = createController({ storage: secretMemory, onChange: (selection) => secretEvents.push(selection) })
  secretController.setAddress(ADDRESS); secretController.save()
  const storedBefore = secretMemory.getItem(KEY)
  for (const [secret, code] of [[PRIVATE_KEY, 'private-key'], [UPPER_KEY, 'private-key'], [`apiKey=${SECRET}`, 'credential'], [PHRASE, 'credential'], [PHRASE24, 'credential'], ...INTL_PHRASES.map((phrase) => [phrase, 'credential'] as const)] as const) {
    secretController.setAddress(secret)
    result = secretController.save()
    const state = secretController.getState()
    check(!result.ok && state.validation?.code === code && state.status.kind === 'error' && state.addressInput === '', `rejected ${code} input is discarded from the field`)
    check(state.selection?.address === ADDRESS && secretMemory.getItem(KEY) === storedBefore, `rejected ${code} input leaves the saved selection and stored envelope unchanged`)
    check(!JSON.stringify(state).includes(secret) && !JSON.stringify(state).includes(SECRET) && !JSON.stringify(state).includes('1'.repeat(40)) && !secretMemory.getItem(KEY)?.includes(SECRET) && !secretMemory.getItem(KEY)?.includes(secret.split(/\s+/)[0]) && !JSON.stringify(state).includes(secret.split(/\s+/)[0]) && !result.message.includes(secret), `rejected ${code} input is never echoed in state, status or storage`)
    equal(secretEvents.length, 1, `rejected ${code} input does not invoke the selection callback`)
  }
  secretController.setAddress('0x1234')
  result = secretController.save()
  check(!result.ok && secretController.getState().validation?.code === 'invalid' && secretController.getState().addressInput === '0x1234', 'ordinary malformed input stays in the field for correction while rejected')
  // Storage unavailable/blocked errors and subscriber cleanup.
  const noEvents: (Selection | null)[] = [], noStorage = createController({ storage: null, onChange: (selection) => noEvents.push(selection) })
  check(noStorage.getState().selection === null, 'a controller without storage starts empty without throwing')
  noStorage.setAddress(ADDRESS)
  result = noStorage.save()
  check(!result.ok && result.selection === null && noStorage.getState().status.kind === 'error' && noStorage.getState().status.message.includes('local storage is unavailable'), 'saving without storage reports an error and keeps the session selection')
  check(noStorage.getState().validation?.code === 'valid', 'a valid address is still reported as valid when persistence fails')
  check(noStorage.clear().ok && noStorage.reload() === null && noEvents.length === 0, 'failed save, clear without selection and reload stay safe without invoking the callback')
  const blockedController = createController({ storage: blocked })
  check(blockedController.getState().selection === null, 'blocked storage reads return an empty selection')
  blockedController.setAddress(ADDRESS)
  result = blockedController.save()
  check(!result.ok && blockedController.getState().status.kind === 'error' && blockedController.getState().status.message.includes('local storage is unavailable'), 'blocked storage writes surface an error without throwing')
  result = blockedController.clear()
  check(!result.ok && blockedController.getState().status.kind === 'error' && blockedController.getState().status.message.includes('could not be cleared'), 'blocked storage clear reports failure instead of publishing success')
  const listenMemory = new MemoryStorage(), subscriber = createController({ storage: listenMemory })
  let notified = 0; const unsubscribe = subscriber.subscribe(() => { notified += 1 })
  subscriber.setVenue('lighter'); equal(notified, 1, 'subscribers are notified on state change')
  unsubscribe(); subscriber.setVenue('hyperliquid'); equal(notified, 1, 'unsubscribed listeners stop receiving updates')
  // Accessible rendered states over injected controllers and storage.
  const empty = createController({ storage: new MemoryStorage() }), emptyHtml = render({ controller: empty })
  const headingId = emptyHtml.match(/<h2[^>]*id="([^"]+)"[^>]*>Tracked wallet<\/h2>/)?.[1] ?? ''
  check(headingId !== '' && emptyHtml.includes(`aria-labelledby="${headingId}"`) && emptyHtml.includes('data-wallet-picker=""'), 'picker renders a labelled section with a heading')
  check(emptyHtml.includes('<fieldset') && emptyHtml.includes('>Venue</legend>') && emptyHtml.includes('Public wallet address'), 'venue and address controls expose visible labels')
  const hyperRadio = inputTag(emptyHtml, 'data-wallet-venue-option="hyperliquid"'), lighterRadio = inputTag(emptyHtml, 'data-wallet-venue-option="lighter"')
  check(hyperRadio.includes('type="radio"') && hyperRadio.includes('checked=""') && lighterRadio.includes('type="radio"') && !lighterRadio.includes('checked=""') && hyperRadio.match(/name="([^"]+)"/)?.[1] === lighterRadio.match(/name="([^"]+)"/)?.[1], 'venue radios share a group and reflect the selected venue')
  const addressInput = inputTag(emptyHtml, 'data-wallet-address=""'), describedBy = addressInput.match(/aria-describedby="([^"]+)"/)?.[1]?.split(' ') ?? []
  check(describedBy.length === 2 && describedBy.every((id) => emptyHtml.includes(`id="${id}"`)) && !addressInput.includes('aria-invalid="true"'), 'address input is described by help and validation regions')
  check(emptyHtml.includes('Private keys, seed phrases and API credentials are rejected and never stored.'), 'help text states that secrets are rejected and never stored')
  check(buttonTag(emptyHtml, 'data-wallet-save=""').includes('type="submit"') && emptyHtml.includes('>Save wallet</button>'), 'save button submits the form')
  check(buttonTag(emptyHtml, 'data-wallet-clear=""').includes('disabled=""') && emptyHtml.includes('>Clear wallet</button>'), 'clear button is disabled when no wallet is saved')
  check(emptyHtml.includes('role="status"') && emptyHtml.includes('aria-live="polite"') && emptyHtml.includes('data-wallet-status="idle"') && !emptyHtml.includes('data-wallet-selection=""'), 'empty state exposes a polite status region and no saved selection')
  equal(render({ controller: empty }), emptyHtml, 'rendering is deterministic for the same controller state')
  const seeded = new MemoryStorage(), seeder = createController({ storage: seeded })
  seeder.setVenue('lighter'); seeder.setAddress(ADDRESS); seeder.save()
  const saved = createController({ storage: seeded }), savedHtml = render({ controller: saved })
  check(savedHtml.includes('data-wallet-saved="true"') && savedHtml.includes('data-wallet-venue="lighter"') && inputTag(savedHtml, 'data-wallet-venue-option="lighter"').includes('checked=""'), 'saved state renders the persisted venue as selected')
  check(savedHtml.includes(`data-wallet-selection-venue="lighter" data-wallet-selection-address="${ADDRESS}"`) && inputTag(savedHtml, 'data-wallet-address=""').includes(`value="${ADDRESS}"`), 'saved state renders the public wallet address and input value')
  check(!buttonTag(savedHtml, 'data-wallet-clear=""').includes('disabled=""') && savedHtml.includes('data-wallet-status="saved"') && savedHtml.includes(`Tracking Lighter public wallet ${ADDRESS}.`), 'saved state enables clear and announces tracking status')
  const switchedMemory = new MemoryStorage(), switcher = createController({ storage: switchedMemory })
  switcher.setAddress(ADDRESS); switcher.save(); switcher.setVenue('lighter')
  const switchedHtml = render({ controller: switcher })
  check(switchedHtml.includes('data-wallet-venue="lighter"') && inputTag(switchedHtml, 'data-wallet-venue-option="lighter"').includes('checked=""') && switchedHtml.includes('data-wallet-selection-venue="hyperliquid"'), 'venue switch updates the draft radio while the saved selection stays until saved')
  const invalid = createController({ storage: new MemoryStorage() }); invalid.setAddress('0x1234'); invalid.save()
  const invalidHtml = render({ controller: invalid })
  check(invalidHtml.includes('data-wallet-validation="invalid"') && invalidHtml.includes('role="alert"') && invalidHtml.includes('text-destructive') && inputTag(invalidHtml, 'data-wallet-address=""').includes('aria-invalid="true"'), 'invalid address renders an alert validation state with aria-invalid')
  check(inputTag(invalidHtml, 'data-wallet-address=""').includes('value="0x1234"') && invalidHtml.includes('data-wallet-status="error"') && !invalidHtml.includes('data-wallet-saved="true"'), 'invalid address keeps the field for correction and never marks it saved')
  const rejected = createController({ storage: new MemoryStorage() }); rejected.setAddress(PRIVATE_KEY); rejected.save()
  const rejectedHtml = render({ controller: rejected })
  check(!rejectedHtml.includes(PRIVATE_KEY) && !rejectedHtml.includes('1'.repeat(40)) && inputTag(rejectedHtml, 'data-wallet-address=""').includes('value=""'), 'rejected private key is discarded and never rendered')
  check(rejectedHtml.includes('data-wallet-validation="private-key"') && rejectedHtml.includes('role="alert"') && rejectedHtml.includes('Private keys are rejected') && rejectedHtml.includes('data-wallet-status="error"'), 'rejected private key renders an alert without echoing the value')
  for (const phrase of [PHRASE, PHRASE24, ...INTL_PHRASES]) {
    const phraseController = createController({ storage: new MemoryStorage() }); phraseController.setAddress(phrase); phraseController.save()
    const phraseHtml = render({ controller: phraseController })
    check(!phraseHtml.includes(phrase) && !phraseHtml.includes(phrase.split(/\s+/)[0]) && inputTag(phraseHtml, 'data-wallet-address=""').includes('value=""') && phraseHtml.includes('data-wallet-validation="credential"') && phraseHtml.includes('role="alert"') && phraseHtml.includes('data-wallet-status="error"') && !phraseHtml.includes('data-wallet-saved="true"'), 'rejected bare recovery phrase is cleared and never rendered')
  }
  const upperController = createController({ storage: new MemoryStorage() }); upperController.setAddress(UPPER_KEY); upperController.save()
  const upperHtml = render({ controller: upperController })
  check(!upperHtml.includes('aB'.repeat(32)) && !upperHtml.includes(UPPER_KEY) && inputTag(upperHtml, 'data-wallet-address=""').includes('value=""') && upperHtml.includes('data-wallet-validation="private-key"') && upperHtml.includes('role="alert"') && upperHtml.includes('data-wallet-status="error"') && !upperHtml.includes('data-wallet-saved="true"'), 'case-insensitive 0X private key is cleared and never rendered')
  const viaStorage = createController({ storage: new MemoryStorage() }), propMemory = new MemoryStorage()
  const propSeeder = createController({ storage: propMemory }); propSeeder.setAddress(ADDRESS); propSeeder.save()
  check(render({ storage: propMemory }).includes(`data-wallet-selection-address="${ADDRESS}"`), 'component accepts an injectable storage adapter for persistence')
  check(render({ controller: viaStorage, storage: propMemory }).includes('data-wallet-saved="false"'), 'an injected controller takes precedence over the storage adapter')
  check(render({ storage: null }).includes('data-wallet-saved="false"'), 'component renders safely without storage')
  // Themes, imports, scope and non-shipped preview harness.
  check(['bg-card', 'text-card-foreground', 'text-muted-foreground', 'ring-foreground/10', 'text-destructive', 'focus-visible:outline-ring', 'bg-secondary', 'text-secondary-foreground', 'border-border', 'bg-background', 'accent-primary'].every((token) => componentSource.includes(token)) && !/#[0-9a-fA-F]{3,8}\b/.test(componentSource), 'component uses semantic theme tokens without raw hex colours')
  equal(themeIds.join(','), 'neutral,stone,mauve,taupe,olive,black,cream', 'all seven appearance themes remain available for token compatibility')
  check([componentSource, controllerSource].every((source) => !/fetch\s*\(|XMLHttpRequest|WebSocket|localStorage|console\.|window\.ethereum|sendTransaction|signTransaction|signMessage|privateKey/.test(source)), 'component and controller contain no network, signing, logging or direct storage access')
  const importsOf = (source: string): string[] => [...source.matchAll(/from '([^']+)'/g)].map((match) => match[1])
  const componentImports = importsOf(componentSource), controllerImports = importsOf(controllerSource)
  check(componentImports.every((path) => ['react', '../../workspace/layoutStorage.ts', '../../workspace/wallets/index.ts', './controller.ts'].includes(path)) && controllerImports.every((path) => ['../../contracts/index.ts', '../../workspace/layoutStorage.ts', '../../workspace/wallets/index.ts', './controller.ts'].includes(path)), 'new modules import only existing UI/workspace/contracts modules')
  check(controllerSource.includes('normalisePublicWalletAddress(') && controllerSource.includes('saveWalletSelection(') && controllerSource.includes('loadWalletSelection(') && controllerSource.includes('clearWalletSelection(') && controllerSource.includes('TRACKED_WALLET_VENUES'), 'controller reuses the existing workspace/wallets API and public-address rule')
  check(indexSource.includes("export * from './controller.ts'") && indexSource.includes('WalletPicker') && indexSource.includes('WalletPickerProps'), 'index exports the controller and WalletPicker component API')
  check(previewSource.includes('never imported by app') && previewSource.includes('/ui/wallet-picker/WalletPicker.tsx') && previewSource.includes('/ui/wallet-picker/controller.ts') && previewSource.includes("import { THEME_IDS } from '/workspace/appearance/index.ts'"), 'preview imports the picker component, controller and seven-theme list')
  check(previewSource.includes('data-wallet-picker-preview') && previewSource.includes('__vizPreviewErrors') && previewSource.includes('__vizPreviewEvents') && previewSource.includes('__vizPreviewStorageWrites') && ['empty', 'saved', 'venue-switch', 'invalid', 'rejected-key', 'failed-clear'].every((state) => previewSource.includes(`'${state}'`)), 'preview harness demonstrates empty, saved, venue-switch, invalid, rejected-key and failed-clear states with error, event and storage-write capture')
  check(previewSource.includes('memoryStorage') && previewSource.includes('getItem') && previewSource.includes('setItem') && !previewSource.includes('localStorage'), 'preview uses deterministic in-memory storage without touching browser storage')
  check(!/https?:\/\/|fetch\s*\(|WebSocket/.test(previewSource) && previewSource.includes('dataset.previewReady = \'true\''), 'preview has no external requests or network calls')
  const shipped = await Promise.all(['/app/App.tsx', '/app/main.tsx', '/ui/Toolbar.tsx', '/container/Container.tsx'].map(raw))
  check(shipped.every((source) => !source.includes('wallet-picker') && !source.includes('WalletPicker')), 'shipped app, toolbar and container do not import wallet-picker')
} finally {
  await server.close()
}
console.log(`PASS: wallet picker checks (${checks} assertions)`)
