---
"@lambda-solver/opencode-effect-harness": patch
---

Pin `effect`, `@effect/platform-node`, `@effect/platform-node-shared`, and `@effect/sql-sqlite-node` to `4.0.1` to match the `opencode@2.0.32` host runtime (`@opencode/*@2.0.32` depend on `effect@4.0.1`). Published `0.3.0` used `4.0.5`, whose `@effect/platform-node-shared` imports `make` from `effect/Path` — an export the host's `4.0.1` runtime does not provide — so the server plugin died at load with `Export named 'make' not found in module 'effect/Path'` (`err_81952049`). Stable `effect/http`, `effect/observability`, `effect/reactivity`, `effect/sql` imports are unchanged.
