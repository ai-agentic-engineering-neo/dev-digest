# Skill Benchmark: onion-architecture

**Skill version**: 1.0.0 · **Model**: claude-opus-5-5 (runs on commit `e35fb7a`; after the benchmark two composition rules were added to `assets/dependency-cruiser.cjs` — `only-composition-imports-modules`, `composition-imports-module-index-only`; baseline = same prompts without the skill, reused from iteration 1)
**Date**: 2026-11-28T08:29:44Z
**Evals**: extract-review-context-from-run-executor, migrate-workspace-module-to-rings, pulls-new-files-summary-endpoint, repos-prune-clone-job, review-agent-archive-patch, settings-feature-models-endpoint (1 run each per configuration)

## Summary

| Metric | With Skill | Without Skill | Delta |
|--------|------------|---------------|-------|
| Pass Rate | 100% ± 0% | 48% ± 26% | +0.52 |
| Time | 159.6s ± 27.7s | 140.8s ± 53.9s | +18.7s |
| Tokens | 96997 ± 10695 | 83362 ± 11895 | +13636 |