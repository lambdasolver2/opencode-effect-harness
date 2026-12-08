import { describe, expect, it } from 'vitest'
import { Effect, Option } from 'effect'
import { Gate } from './Gate.ts'
import { Input } from '../Input.ts'
import { Intent } from '../Intent.ts'

/** Gate under test; `loaded` is the number of distinct effect-* skills. */
const makeGate = (
	strictAgents: ReadonlyArray<string>,
	options: { readonly failClosed?: boolean; readonly loaded?: number } = {}
) =>
	Gate.rule({
		min: 4,
		strictAgents,
		failClosed: options.failClosed ?? true,
		reason: (l) => Effect.succeed(`blocked ${String(l)}`),
		loaded: () => Effect.succeed(options.loaded ?? 2),
		project: (_cwd, i) =>
			Effect.succeed(
				new Input.Value({
					filePath: Option.fromUndefinedOr(i.filePath),
					content: Option.some(i instanceof Intent.WriteFile ? i.content : ''),
					changedSpans: Option.none(), command: Option.none(), pattern: Option.none(),
					query: Option.none(), url: Option.none(), prompt: Option.none()
				})
			)
	})

const intent = (content: string, filePath = 'src/x.ts') =>
	new Intent.WriteFile({ phase: 'before', filePath, content })

type GateRule = ReturnType<typeof makeGate>

const decide = (
	gate: GateRule,
	writeIntent: Intent.WriteFile | Intent.EditFile,
	agent = 'build'
) =>
	Effect.runPromise(
		gate.evaluate({
			activeBranch: { entries: [] } as never, cwd: '/p',
			agent, sessionId: 's1',
			writeIntent
		})
	)

const expectBlocked = (decisions: ReadonlyArray<{ readonly _tag: string }>) => {
	expect(decisions).toHaveLength(1)
	expect(decisions[0]?._tag).toBe('BlockToolCall')
}

const expectAllowed = (decisions: ReadonlyArray<unknown>) => {
	expect(decisions).toEqual([])
}

describe('Gate', () => {
	it('blocks strict agent below threshold', async () => {
		expectBlocked(await decide(makeGate(['build']), intent('import { Effect } from "effect";')))
	})

	it('is advisory for non-strict agents', async () => {
		expectAllowed(await decide(makeGate(['build']), intent('Effect.succeed(1)'), 'plan'))
	})
})

describe('Gate — only source files can carry Effect code (false-positive regression)', () => {
	const gate = makeGate(['build'])

	it('.md with the "| Improvement | Effect |" table → not blocked', async () => {
		const table = [
			'| Improvement | Effect |',
			'|---|---|',
			'| Batch signatures | one notary signature per tick |'
		].join('\n')
		expectAllowed(await decide(gate, intent(table, 'docs/notes.md')))
	})

	it('.md with "Effects as data" and "the effect on speed" → not blocked', async () => {
		const prose = '## Effects as data\n\nThe effect on speed is small; Effect.gen is how it reads.'
		expectAllowed(await decide(gate, intent(prose, 'README.md')))
	})

	it('.txt mentioning Effect → not blocked', async () => {
		expectAllowed(await decide(gate, intent('Effect<A> and Effect.gen everywhere', 'notes.txt')))
	})

	it('.json mentioning Effect → not blocked', async () => {
		expectAllowed(
			await decide(gate, intent('{ "Effect": "import { Effect } from \'effect\'" }', 'data.json'))
		)
	})

	it('.yaml mentioning Effect → not blocked', async () => {
		expectAllowed(await decide(gate, intent('title: Effect\nnote: "Effect.gen"', 'cfg.yaml')))
	})

	it('a non-source edit is not gated even when projection is unavailable (fail-closed)', async () => {
		const edit = new Intent.EditFile({
			phase: 'before',
			filePath: 'docs/plan.md',
			replacements: [{ oldText: 'x', newText: 'Effect' }]
		})
		const unavailable = Gate.rule({
			min: 4, strictAgents: ['build'], failClosed: true,
			reason: (l) => Effect.succeed(`blocked ${String(l)}`),
			loaded: () => Effect.succeed(0),
			project: () =>
				Effect.succeed(new Input.Value({ ...Input.empty(), projectionError: 'missing-old-text' }))
		})
		expectAllowed(await decide(unavailable, edit))
	})

	it('.ts with only "// uses Effect later" → not blocked', async () => {
		expectAllowed(await decide(gate, intent('// uses Effect later\nexport const x = 1\n')))
	})

	it('.ts with import { Effect } from \'effect\' → blocked below the minimum', async () => {
		expectBlocked(await decide(gate, intent("import { Effect } from 'effect'\n")))
	})

	it('.ts importing Effect from a local barrel and calling Effect.gen → blocked', async () => {
		const source = "import { Effect } from './prelude'\nexport const run = Effect.gen(function* () {})\n"
		expectBlocked(await decide(gate, intent(source)))
	})

	it('.ts with import * as S from \'@effect/platform\' → blocked', async () => {
		expectBlocked(await decide(gate, intent("import * as S from '@effect/platform'\n")))
	})

	it('the same blocked .ts cases pass once enough skills are loaded', async () => {
		const loaded = makeGate(['build'], { loaded: 4 })
		const sources = [
			"import { Effect } from 'effect'\n",
			"import { Effect } from './prelude'\nexport const run = Effect.gen(function* () {})\n",
			"import * as S from '@effect/platform'\n"
		]
		const results = await Promise.all(sources.map((source) => decide(loaded, intent(source))))
		results.forEach(expectAllowed)
	})

	it('a .ts write whose result has no Effect code passes', async () => {
		expectAllowed(await decide(gate, intent('export const x = 1\n')))
	})
})
