# Design: Multi-Agent Review

Transcribed from a pasted image; not the original. Six screenshots (39–44), dark theme, app shell
with the left sidebar. Texts are quoted exactly as visible.

## Common shell (all screens)
- Sidebar top: logo "DevDigest"; repo switcher "acme/payments-a…", sub-line "main · synced 2m ago".
- Group "WORKSPACE": "Pull Requests" (badge "7"), "Onboarding Tour", "Project Context".
- Group "SKILLS LAB": "Skills", "Agents", "Conventions", "Eval Dashboard".
- Group "GLOBAL": "Memory", "Multi-Agent Review" (highlighted on screens 39–43), "Agent Performance", "CI Runs".
- Bottom: "Settings".
- Top bar: breadcrumb on the left; search "Search or jump to..." with "⌘K"; refresh icon; bell icon; avatar "Y".

## Screen 39 — Configure run, filled
- Breadcrumb: "Multi-Agent Review" › "Configure run".
- Title: "Run a Multi-Agent Review".
- Subtitle: "Pick a pull request and choose which agents to fan out — they run in parallel and you compare their findings side by side."
- Step "1" "Pull request": dropdown with PR icon, "#482 · Add rate limiting to public API endpoints", chevron.
- Step "2" "Agents to run"; right-aligned blue link "Select all".
- Agent cards, full width, one per row; each: checkbox, coloured icon tile, bold name, one-line grey text below the name, right-aligned mono "<time> · <cost>". The border and checkbox use the agent colour when the card is checked.
  - Checked, red, shield icon: "Security" — "Two critical exposures: a committed live key and an SSRF-shaped webhook forwarder. Block." — "8.2s · $0.06".
  - Checked, amber, lightning icon: "Performance" — "N+1 in the user list will bite under the new limiter. Redis round-trip is acceptable." — "7.4s · $0.05".
  - Checked, blue, light-bulb icon: "Junior Mentor" — "Readable change. A couple of naming + magic-number nits worth fixing before merge." — "6.9s · $0.04".
  - Checked, purple, people icon: "Customer-Facing" — "Missing Retry-After breaks well-behaved client back-off — a real DX regression." — "7.1s · $0.05".
  - Unchecked, grey border, green icon: "Architecture" — "Second Redis connection duplicates the session-cache client. Consolidate on the singleton." — "9.1s · $0.07".
- Agent names on the cards have very low contrast against the card background.
- Primary blue button with people icon: "Run multi-agent review (4)"; to its right, mono grey: "≈ 8.2s · $0.20 · parallel fan-out".

## Screen 40 — Configure run, empty
- Same header, title and subtitle as 39.
- Step "1" "Pull request": dropdown "Select a pull request...".
- Step "2" "Agents to run" (step number and label greyed).
- Dashed placeholder box: PR icon tile, bold "Pick a pull request first", grey "Choose which PR to review above, then select the agents to run on it."
- Button "Run multi-agent review (4)" in the same enabled blue style as 39.

## Screen 41 — Results, Columns mode
- Breadcrumb: "Multi-Agent Review" › "#482".
- Header row: secondary button with gear "Configure run"; title "Multi-Agent Review"; grey "4 selected agents · parallel"; segmented toggle on the right "Columns" (active) | "Tabs".
- Second row: grey "#482", bold "Add rate limiting to public API endpoints"; right-aligned with chip icon "4 agents · fan-out via worktrees · 8.2s total · $0.20".
- Four equal columns, each with a coloured top border, icon, name, mono "<time> · <cost>", score ring on the right:
  - "Security" "8.2s · $0.06", ring "38" (red). Findings: critical icon "Hardcoded Stripe secret key in commit" `src/config.ts:12`; critical icon "Lethal trifecta: untrusted input reaches exfil path" `src/api/public/webhooks.ts:61`; warning icon "Retry-After header omitted on 429" `src/middleware/ratelimit.ts:52`. Footer: "View trace" — "3 findings".
  - "Performance" "7.4s · $0.05", ring "64" (amber). Findings: warning "N+1 query in user list endpoint" `src/api/users.ts:45`; suggestion "Pipeline INCR+EXPIRE into one round-trip" `src/middleware/ratelimit.ts:27`. Footer: "View trace" — "2 findings".
  - "Junior Mentor" "6.9s · $0.04", ring "72". Findings: suggestion "Extract magic number 3600" `src/middleware/ratelimit.ts:28`; suggestion "No test covers the 429 path" `test/ratelimit.test.ts:1`. Footer: "View trace" — "2 findings".
  - "Customer-Facing" "7.1s · $0.05", ring "58". Findings: warning "Retry-After header omitted on 429" `src/middleware/ratelimit.ts:52`; warning "429 body has no machine-readable error code" `src/middleware/ratelimit.ts:52`. Footer: "View trace" — "2 findings".
- Each finding card: left border in severity colour, severity icon, bold title, mono grey `file:line`.
- Section header with pulse icon "WHERE AGENTS DISAGREE"; right: "Show only conflicts" with a toggle (off).
- Disagreement card 1: code icon, mono `src/middleware/ratelimit.ts:28`, bold "Magic number 3600". Three cells:
  - "Junior Mentor" — blue dot "SUGGESTION" — "Extract for readability."
  - "Security" — grey dot "did not flag" — "Not a security concern."
  - "Architecture" — grey dot "did not flag" — "Cosmetic; out of scope for arch review."
- Disagreement card 2: `src/middleware/ratelimit.ts:52`, "429 response shape". Cells:
  - "Customer-Facing" — amber dot "WARNING" — "Needs machine-readable code + Retry-After."
  - "Performance" — "did not flag" — "No perf impact."
  - "Security" — "did not flag" — "No security impact."

## Screen 42 — Results, Tabs mode (43 is identical with the "Tabs" toggle focused)
- Same header as 41, toggle "Tabs" active.
- Tab bar: "Security 38" (active, red underline), "Performance 64", "Junior Mentor 72", "Customer-Facing 58"; each tab has the agent icon; the score is coloured.
- Agent summary card (red left border): ring "38", red "Security", text "Two critical exposures: a committed live key and an SSRF-shaped webhook forwarder. Block."; right: mono "View trace", "8.2s ·", "$0.06".
- Expanded finding card: critical icon, "Hardcoded Stripe secret key in commit", category chip "security", collapse chevron; mono `src/config.ts:12`, green dot "98% conf".
  - Body: "Line 12 contains a literal string starting with `sk_live_`, which appears to be a Stripe **secret key**. Committing this exposes it to anyone with read access to the repo — including via git history even after a later removal."
  - Label "SUGGESTED FIX": "Move the key to an environment variable. Add `STRIPE_SECRET_KEY=...` to your `.env` and reference it via `process.env.STRIPE_SECRET_KEY`. **Rotate the key immediately** — assume it's already compromised."
  - Buttons: "Accept" (check), "Dismiss" (x), "Learn" (brain), "Turn into eval case" (flask), "Reply to author" (speech bubble).
- Collapsed cards: "Lethal trifecta: untrusted input reaches exfil path", chip "security", `src/api/public/webhooks.ts:61-74`, "79% conf"; "Retry-After header omitted on 429", chip "bug", `src/middleware/ratelimit.ts:52`, "81% conf".
- Below: the same "WHERE AGENTS DISAGREE" block as screen 41.

## Screen 44 — PR page with the agent picker open
- Breadcrumb: "acme/payments-api" › "Pull Requests" › "#482".
- Header: "#482 Add rate limiting to public API endpoints"; author "marisa.koch", "feat/rate-limit-public → main", "+247 -38", "opened 3h ago", amber chip "Needs review".
- Buttons: "View on GitHub", "Run Review" (sparkles, chevron; outlined/focused), "Compose review" (blue, chevron).
- Tabs: "Overview" (active), "Agent runs 7", "Files changed 9".
- Popover under "Run Review": header "PICK AGENTS TO RUN", blue link "Clear".
  - Rows: checked checkbox, chip icon, "Security Reviewer", right "~6s"; checked checkbox, chip icon, "Performance Reviewer", right "~6s". Agent names have very low contrast.
  - Blue full-width button with people icon "Run multi-agent review (2)".
  - Footer row with gear: "Configure agents...".
- Page body behind the popover: PR BRIEF card ("Request changes", "6 findings · 2 blockers", score "61" "PR SCORE", "$0.014 8.2K→1.3K"), INTENT, BLAST RADIUS, "REVIEW FOCUS — READ THESE FIRST 4" (unchanged surfaces).
