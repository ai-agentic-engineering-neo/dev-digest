---
name: lethal-trifecta
description: Flag the diff when one LLM or agent flow gains all three of access to private data, exposure to untrusted content and a way to send data out.
type: security
---

## What to check
An agent or LLM call is exploitable by prompt injection when it has **all three**:
1. **Private data**: secrets, tokens, DB rows, private repo code, user PII in its context or reachable by its tools.
2. **Untrusted content**: PR bodies, diffs, issue comments, web pages, emails, uploaded files, third-party skills fed into the same prompt.
3. **An exfiltration path**: tools that make outbound requests, post comments, write files, render links/images, or call webhooks.

Flag the change that **completes** the trifecta (adds the third leg), and name all three legs with `file:line`.

## How to decide
- Trace the flow: which prompt receives the untrusted text, and which tools that same model call can invoke.
- Delimiting untrusted text (`wrapUntrusted`) lowers risk but does not remove a leg — still report it.
- A human approval step before the outbound action breaks the exfiltration leg.

## Example
A reviewer that reads the PR body (untrusted) and repo secrets (private), and now gets a `post_comment(url, body)` tool with an arbitrary URL → CRITICAL.

## Severity
- **CRITICAL**: all three legs present with no human in the loop.
- **WARNING**: two legs present and the diff makes the third easy to add (e.g. a generic `fetch` tool).
- **SUGGESTION**: hardening that removes a leg (allowlist hosts, drop a secret from context).

## Do not flag
- Flows with no LLM/agent in them (use injection-sinks).
- Read-only tools whose output never leaves the system.
