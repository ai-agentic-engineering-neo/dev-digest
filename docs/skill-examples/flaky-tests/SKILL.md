---
name: flaky-tests
description: Use when the diff adds or changes tests. Flag anything that can make a test pass or fail without a code change.
---

Flag a test that depends on:

- **real time**: `Date.now()`, `new Date()` or timers without fake timers or an injected clock;
- **fixed sleeps**: `setTimeout`/`sleep` used to wait for async work instead of awaiting the condition;
- **randomness**: unseeded `Math.random()` or random ids in assertions;
- **order**: assertions on the order of an unordered query or `Object.keys` of external data;
- **shared state**: module-level mutables, env vars or DB rows left behind for the next test;
- **the network** or the host filesystem.

For each, name what varies between runs and give the deterministic replacement.
