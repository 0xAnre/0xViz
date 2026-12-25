/** Deterministic generic Shared Data Engine stream hook checks; run with `node engine/sharedStream.test.ts`. */
import { failSharedStream, publishToConsumers, releaseConsumer, reportListenerError, sharedStreamKey, stopUpstream, type SharedStreamState, type StreamConsumer, type StreamListener } from './index.ts'

let checks = 0
function check(condition: unknown, message: string): asserts condition { if (!condition) throw new Error(`FAIL: ${message}`); checks += 1 }
function equal(actual: unknown, expected: unknown, message: string): void { check(actual === expected, `${message} (expected ${String(expected)}, got ${String(actual)})`) }

type TestListener = StreamListener & { values: string[]; errors: unknown[] }
interface TestStream extends SharedStreamState<TestListener> { disposed: number }
const makeListener = (values: string[] = [], errors: unknown[] = []): TestListener => ({ values, errors, onError(error) { this.errors.push(error) } })
const makeStream = (key: string, upstream?: { unsubscribe(): void }): TestStream => ({ key, consumers: new Set(), upstream, disposed: 0 })
const join = (stream: TestStream, listener: TestListener): StreamConsumer<TestListener> => { const consumer = { listener, active: true }; stream.consumers.add(consumer); return consumer }
const request = (settings?: Record<string, string | number | boolean>) => ({ connectorId: 'fake', dataType: 'trades' as const, instrument: 'BTCUSDT', settings })

equal(sharedStreamKey(request({ b: 2, a: 'x' })), sharedStreamKey(request({ a: 'x', b: 2 })), 'stream key ignores settings key order')
check(sharedStreamKey(request({ a: 1 })) !== sharedStreamKey(request({ a: 2 })), 'stream key distinguishes stream settings')
check(sharedStreamKey(request()) !== sharedStreamKey({ ...request(), connectorId: 'other' }), 'stream key distinguishes connector source')

const values: string[] = [], healthyErrors: unknown[] = [], errors: unknown[] = []
const healthy = makeListener(values, healthyErrors), failing = makeListener([], errors)
const throwing: TestListener = { values: [], errors: [] }
const listenerError = new Error('listener failed')
failing.onError = (error) => { errors.push(error); throw new Error('error handler failed') }
const inactive = makeListener(), consumers = new Set<StreamConsumer<TestListener>>([{ listener: healthy, active: true }, { listener: failing, active: true }, { listener: inactive, active: false }])
publishToConsumers(consumers, (listener) => { if (listener === healthy) { listener.values.push('ok'); throw listenerError } listener.values.push('later') })
equal(values.length, 1, 'a throwing consumer receives its update')
equal(failing.values[0], 'later', 'a throwing consumer does not stop later consumers')
equal(inactive.values.length, 0, 'inactive consumer is skipped')
equal(healthyErrors[0], listenerError, 'consumer throw is reported to that consumer')
reportListenerError(failing, 'nested')
equal(errors[0], 'nested', 'reportListenerError isolates a throwing onError handler')
reportListenerError(throwing, 'plain')
equal(throwing.errors.length, 0, 'listener without onError ignores errors')
let stops = 0
stopUpstream({ unsubscribe() { stops += 1; throw new Error('stop failed') } })
equal(stops, 1, 'upstream stop failure is isolated')

const streams = new Map<string, TestStream>()
const stream = makeStream('k', { unsubscribe() { stops += 1; throw new Error('stop failed') } })
streams.set(stream.key, stream)
const first = join(stream, makeListener()), second = join(stream, makeListener())
releaseConsumer(streams, stream, first, (item) => { item.disposed += 1 })
equal(`${streams.has('k')}/${stream.disposed}/${stops}`, 'true/0/1', 'releasing a non-last consumer keeps the stream and upstream')
releaseConsumer(streams, stream, second, (item) => { item.disposed += 1 })
releaseConsumer(streams, stream, second, (item) => { item.disposed += 1 })
equal(`${streams.has('k')}/${stream.disposed}/${stops}`, 'false/1/2', 'last release deletes, disposes once and stops upstream once')
equal(stream.upstream, undefined, 'released stream clears its upstream')

const failed = makeStream('k', { unsubscribe() { stops += 1 } })
streams.set(failed.key, failed)
const listeners = [makeListener(), makeListener()]
const attached = listeners.map((listener) => join(failed, listener))
const failure = new Error('start failed')
failSharedStream(streams, failed, failure, (item) => { item.disposed += 1 })
equal(`${streams.has('k')}/${failed.disposed}/${stops}`, 'false/1/3', 'failed stream is removed, disposed and stopped')
equal(attached.every((consumer) => !consumer.active), true, 'failed stream deactivates every consumer')
equal(listeners.every((listener) => listener.errors[0] === failure), true, 'failed stream notifies every attached consumer')
failSharedStream(streams, failed, failure, (item) => { item.disposed += 1 })
equal(`${failed.disposed}/${stops}`, '1/3', 'stale failed stream is ignored')
console.log(`PASS: shared stream engine checks (${checks} assertions)`)
