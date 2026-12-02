# Deterministic checks over ADDED lines of .claude/pr-self-review/changes.patch.
# Output (TSV): severity  rule  file  line  evidence  fix
# Only rules that are unambiguous live here; judgement calls belong to the LLM pass.

function emit(sev, rule, ln, txt, fix) {
  gsub(/\t/, " ", txt)
  print sev, rule, file, ln, substr(txt, 1, 200), fix
}

function check(t,    isTs, isClient) {
  isTs = (file ~ /\.[cm]?tsx?$/)
  isClient = (file ~ /^client\/src\// && file !~ /vendor/)

  # --- onion-architecture (server/, new code only — we only see added lines) ---
  if (file ~ /^server\/src\/modules\/[^\/]+\/routes\.ts$/ &&
      t ~ /from +["\047](drizzle-orm|.*\/db\/)/)
    emit("critical", "ONION-ROUTE-SQL", ln, t, "routes.ts must only parse -> call service -> respond; move DB access to repository.ts")

  if (file ~ /^server\/src\/modules\/[^\/]+\/service\.ts$/ &&
      (t ~ /from +["\047](drizzle-orm|fastify)/ || t ~ /from +["\047][.\/]+.*adapters\//))
    emit("critical", "ONION-SERVICE-OUTER", ln, t, "service.ts depends on ports/container, never on drizzle, fastify or concrete adapters")

  if (file ~ /^server\/src\/adapters\// && t ~ /from +["\047][.\/]+.*modules\//)
    emit("critical", "ONION-ADAPTER-MODULE", ln, t, "adapters implement ports and must not import modules/**")

  if (file ~ /\/helpers\.ts$/ && t ~ /process\.env/)
    emit("critical", "ONION-DOMAIN-ENV", ln, t, "helpers.ts is domain: no process.env / I/O; pass values in")

  if (file ~ /^server\/src\// && file !~ /(container|mocks)\.ts$/ && file !~ /\.test\.ts$/ &&
      t ~ /new +[A-Za-z]*(Repository|Adapter)\(/)
    emit("major", "ONION-NEW-OUTSIDE-CONTAINER", ln, t, "construct repositories/adapters only in platform/container.ts")

  # --- frontend-ui-architecture (client/) ---
  if (isClient && isTs && file !~ /(\/lib\/|\.test\.)/ && t ~ /(^|[^A-Za-z_.])fetch\(/)
    emit("critical", "UI-RAW-FETCH", ln, t, "route data access through hooks -> apiFetch; no fetch() in components/pages")

  if (isClient && isTs && t ~ /^[ \t]*(export +)?(const +)?enum +[A-Za-z]/)
    emit("critical", "UI-ENUM", ln, t, "use an `as const` object + derived union type instead of enum")

  if (isClient && isTs && t ~ /^[ \t]*export +\* +from/)
    emit("critical", "UI-BARREL", ln, t, "no new `export *` barrels (per-component index.ts only)")

  # --- project-wide ---
  if (file ~ /\.(test|spec)\.[tj]sx?$/ && t ~ /(^|[^A-Za-z_])(it|test|describe)\.(skip|only)\(/)
    emit("critical", "TEST-SKIP-ONLY", ln, t, "remove .skip/.only — skipped tests are not evidence")

  if (isTs && t ~ /from +["\047]zod\/v4["\047]/)
    emit("critical", "ZOD-V4", ln, t, "project is on Zod 3.x; do not use the v4 API")

  if (isTs && t ~ /from +["\047](\.\.\/)+(server|client|reviewer-core|e2e)\/src/)
    emit("critical", "CROSS-PKG-RELATIVE", ln, t, "cross-package imports go through tsconfig aliases (@devdigest/*)")

  if (file !~ /(pnpm-lock\.yaml|package-lock\.json)$/ &&
      t ~ /(AKIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|ghp_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{30,}|sk-[A-Za-z0-9_-]{24,}|xox[bpa]-[A-Za-z0-9-]{10,})/)
    emit("critical", "SECRET-IN-DIFF", ln, "(secret-like token, redacted)", "remove the secret, rotate it, load it from env")

  if (file !~ /\.md$/ && t ~ /docker[ -]compose +down[^#]* -v/)
    emit("critical", "DB-VOLUME-WIPE", ln, t, "never `docker compose down -v` — it deletes the dev DB volume")
}

/^\+\+\+ / { f = $0; sub(/^\+\+\+ (b\/)?/, "", f); file = f; next }
/^@@/      { match($0, /\+[0-9]+/); ln = substr($0, RSTART + 1, RLENGTH - 1) + 0; next }
/^\+/      { if (file !~ /^\.claude\/skills\/pr-self-review\/scripts\//) check(substr($0, 2)); ln++; next }
