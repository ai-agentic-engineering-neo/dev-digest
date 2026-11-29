# Flaky test patterns: before and after

## Sleeping instead of awaiting

```ts
// Flaky: passes only if the gateway resolves within 100 ms.
issueRefund(gateway, 'ch_1', input);
await new Promise((resolve) => setTimeout(resolve, 100));
expect(gateway.refund).toHaveBeenCalled();

// Deterministic: await the work and assert its result.
const result = await issueRefund(gateway, 'ch_1', input);
expect(result.status).toBe('refunded');
```

## Real clock at a boundary

```ts
// Flaky: fails when the run crosses midnight or DST.
const chargedAt = new Date(Date.now() - 30 * 86_400_000);
expect(calculateRefund({ ...input, chargedAt }).late).toBe(false);

// Deterministic: pin "now".
const now = new Date('2026-03-31T12:00:00Z');
const chargedAt = new Date('2026-03-01T12:00:00Z');
expect(calculateRefund({ ...input, chargedAt, now }).late).toBe(false);
```

## Timers in the code under test

```ts
// Flaky and slow: waits for a real 5 s backoff.
await retryWithBackoff(task);

// Deterministic: fake timers.
vi.useFakeTimers();
const pending = retryWithBackoff(task);
await vi.advanceTimersByTimeAsync(5_000);
await expect(pending).resolves.toBe('ok');
vi.useRealTimers();
```

## Shared state between tests

```ts
// Flaky: the second test depends on the first one's insert.
const cache = new Map();
it('stores', () => { cache.set('a', 1); });
it('reads', () => { expect(cache.get('a')).toBe(1); });

// Deterministic: each test builds its own state.
let cache: Map<string, number>;
beforeEach(() => { cache = new Map([['a', 1]]); });
```
