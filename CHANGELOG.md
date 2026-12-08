# Changelog

## 0.3.1

### Patch Changes

- 0af7697: Pin `effect`, `@effect/platform-node`, `@effect/platform-node-shared`, and `@effect/sql-sqlite-node` to `4.0.1` to match the `opencode@2.0.32` host runtime (`@opencode/*@2.0.32` depend on `effect@4.0.1`). Published `0.3.0` used `4.0.5`, whose `@effect/platform-node-shared` imports `make` from `effect/Path` — an export the host's `4.0.1` runtime does not provide — so the server plugin died at load with `Export named 'make' not found in module 'effect/Path'` (`err_81952049`). Stable `effect/http`, `effect/observability`, `effect/reactivity`, `effect/sql` imports are unchanged.
- 0a33241: Gate false positives, a disable that really disables, skill-tool crediting, and a working TUI toggle.

  - **No more gating of prose.** The skill gate now checks only JS/TS source files (`.ts .tsx .mts .cts .js .jsx .mjs .cjs`). Markdown, text, JSON, YAML and every other file type are never gated, not even under `failClosedForGate`. Inside source files it looks for code, not the word "Effect": with comments stripped, a module reference to `effect`, `effect/…` or `@effect/…` (`import`/`export … from`, side-effect `import`, `require()`, dynamic `import()`), or `Effect.<member>` / `Effect<…>` outside string literals. A markdown table with an "Effect" column, or a `// uses Effect later` comment, no longer blocks a write.
  - **Disabled means disabled.** When the harness is off for a call — plugin option `harness.enabled: false`, the agent's `request.body["opencode-effect-harness"] = false` opt-out, or the per-directory mode — no hook blocks anything. That covers the gate, the destructive-shell and unparseable-patch blocks, the project-root containment check and every fail-closed path. The plugin option and the opt-out are decided before any session lookup. If only the per-directory mode could say "off" but the session location (or the stored mode) cannot be read, the existing fail-closed behaviour is kept, now for strict agents only, and its message names `harness.enabled: false` as the way out. While enabled, these checks behave as before.
  - **Skill-tool loads count.** OpenCode's `skill` tool does not emit `session.skill.activated`, so skills loaded with it were never credited and the gate reported `0/4`. Completed `skill` tool calls for `effect-*` skills are now credited, like reads of the bundled `SKILL.md` files.
  - **The per-directory mode covers subdirectories.** A setting is stored for one directory (same storage key as before, so existing settings keep working without migration), and a lookup walks from the session directory up to the root: the nearest stored setting wins, and with none stored the harness is enabled. A toggle in a parent covers the whole subtree; a toggle in a subdirectory overrides the parent there.
  - **The TUI "Toggle Harness" command works.** It toggles the same server-side mode as `harness_toggle`, through a plugin RPC (`opencode.effect-harness.mode`: `status`, `toggle`, `changed` event), and reports the new state. The footer shows the real state for the current directory (`● harness active` / `○ harness disabled`) and updates after any toggle, instead of always saying "harness active".

## 0.3.0

### Minor Changes

- f21f0f3: Fix opencode2 server plugin load failure (`err_dc9cbe24`). Migrate from `effect/unstable/*` to host-provided stable `effect/http`, `effect/observability`, `effect/sql`, `effect/reactivity`, upgrade to `effect@4.0.5` with `@opencode/*@2.0.32` plugin APIs, and require `opencode >= 2.0.32`.

## 0.2.2

### Patch Changes

- 85ef559: Declare `output` string schemas on all tools and return the summary as structured output instead of `undefined`, so schema-strict hosts (API/Code-Mode) accept tool results. Display behavior unchanged.

## 0.2.1

### Patch Changes

- aac22d8: Add npm version badge; first automated release through the trusted-publishing pipeline.

## 0.2.0

### Patch Changes

- 2be77d1: Publish to public npm via trusted publishing. Align packaging with OpenCode V2 plugin conventions (`dist/index.js` + `dist/tui.js`).

## Unreleased

### Benchmark store (compound benchmark mode, spec 06)

- DB-first benchmark workflow: SQLite store (`packages/bench-store`, Effect SQL) with
  immutable task revisions, pending→terminal trial state machine (guarded UPDATE …
  RETURNING, crash-resumable), atomic job completion (status + INSERT-only leading
  solution + hash-verified history in one transaction), per-trial trace events.
- `effect_harness_compound` benchmark ops: `task.create/update/get/list`,
  `profile.add/list`, `benchmark.start/status/leading/history/trial`;
  `mine-evolve` remains an explicit REM-4 error.
- OpenCode candidate/judge executor: catalog + exact `Model.VariantID` validation,
  isolated per-trial `location`, origin-registered read-only children,
  `session.generate` as the canonical output path, interrupt only on timeout.
- Evaluator registry (`design-brief@1`): Schema-decoded DesignBrief contract,
  bounds checks, ast-grep snippet syntax diagnostics, schema-validated judge
  dimensions (every rubric dimension bounded to [0,1]).
- Motel/OTLP visibility (opt-in `compound.benchmark.otel`): `benchmark.*` span/log
  attributes; prompt/output content is never exported.
- Per-agent opt-out via agent `request.body` key `opencode-effect-harness: false`.

### Catalog

- TypeScript module: **54 skills / 47 patterns / 4 guidance** (upstream sync adds
  `effect-scheduling`; `prefer-recursion-over-while` is a documented local extra).
- API corrections: `Schema.TaggedError` / `Schema.Error` (was beta-era
  `TaggedErrorClass` / `ErrorClass` naming), manifest regenerated.

## 0.1.0

Initial release.

### Migrated from pi-effect-harness

- Skill gate: blocks Effect-code writes until 4 `effect-*` skills are loaded
- Pattern feedback: 46 ast-grep/regex detectors with full guidance + suggested skills
- Policy header: merged guidance docs + runtime policy lines
- Reference clone: shared user-level `effect-smol` clone at `~/.cache/effect-v4/`
- Skill telemetry: JSONL metrics log + `/effect-skill-stats` tool
- Mode toggle: per-project persistence via OpenCode storage

### New: Verifier subsystem

- `effect_harness_verify` tool: language checkers + Effect pattern/skill-evidence + optional semantic review
- Per-language verification modules (TypeScript bundled, bend example)
- Deterministic checks never invoke an LLM; semantic review is explicitly separated

### New: Critic subsystem

- `harness_critic` tool: independent read-only reviewer for builder reasoning
- Detects logical flaws, hallucinations, architecture drift, domain/reference errors

### New: Compound subsystem

- Benchmark mode: one run per configured model on a task suite, scored
- Mine & evolve mode: session mining → two-stage distillation → AVO-style prompt evolution
- Blueprint markdown modules: testable prompts with solution traces and scores
