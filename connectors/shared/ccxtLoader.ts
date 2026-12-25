/** Minimal CCXT/CCXT Pro exchange client surface needed by the shared loader. */
export interface CcxtExchange { close?(): Promise<unknown> | unknown }
/** ESM default export of a CCXT exchange module. */
export type CcxtExchangeConstructor<T extends CcxtExchange> = new (config?: Record<string, unknown>) => T
/** Lazy loader for one CCXT exchange module. */
export interface CcxtLazyLoader<T extends CcxtExchange> { create(): Promise<T> }
/**
 * Wraps the literal dynamic-import thunk of one exchange module supplied by the connector call
 * site (for example a `ccxt/pro/<exchange>.js` module). The thunk never runs at module load,
 * the literal specifier stays visible to bundlers as a lazy chunk boundary, and the resolved
 * constructor is cached for later creates.
 */
export function createCcxtLazyLoader<T extends CcxtExchange>(
  importModule: () => Promise<unknown>, config?: Record<string, unknown>,
): CcxtLazyLoader<T> {
  let constructorPromise: Promise<CcxtExchangeConstructor<T>> | undefined
  const loadConstructor = (): Promise<CcxtExchangeConstructor<T>> => {
    if (!constructorPromise) {
      const pending = Promise.resolve().then(importModule).then((loaded: unknown) => {
        const exported = (loaded as { default?: unknown } | null)?.default
        if (typeof exported !== 'function') throw new Error('CCXT exchange module must default-export a constructor.')
        return exported as CcxtExchangeConstructor<T>
      })
      constructorPromise = pending
      void pending.catch(() => { if (constructorPromise === pending) constructorPromise = undefined })
    }
    return constructorPromise
  }
  return { create: async () => new (await loadConstructor())(config) }
}
