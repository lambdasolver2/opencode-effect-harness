/**
 * End-to-end hook behaviour through the real plugin and a mock host:
 *  - disable means disabled (plugin option, per-directory mode via
 *    `harness_toggle` or the TUI RPC, per-agent opt-out) on every blocking path;
 *  - skill-tool loads count toward the gate;
 *  - the TUI view logic against the real server RPC handlers.
 */
import { Cause, Effect, Exit, Stream } from 'effect'
import { describe, expect, it } from 'vitest'

import plugin from '../index.ts'
import { footerText, refreshLabel, toggleMode, type ModeClient } from '../mode/View.ts'

const ROOT = process.cwd()
const CHILD = `${ROOT}/packages`
const GRANDCHILD = `${ROOT}/packages/shared`

const EFFECT_TS = "import { Effect } from 'effect'\nexport const run = Effect.succeed(1)\n"

type Handler = (event: Record<string, unknown>) => Effect.Effect<void, unknown>
type RpcHandler = (input: unknown, call: { error: (type: string, message: string, data?: unknown) => unknown }) => Effect.Effect<unknown, unknown>
interface ToolDef {
	readonly name: string
	readonly execute: (input: unknown, ctx: { readonly sessionID: string }) => Effect.Effect<unknown, unknown>
}

interface HostOptions {
	readonly options?: unknown
	/** sessionID → directory; a missing session fails the lookup. */
	readonly sessions?: Readonly<Record<string, string>>
	/** Storage keys whose reads DIE (an evaluation that throws). */
	readonly dieOn?: (key: string) => boolean
	readonly storage?: Readonly<Record<string, unknown>>
	readonly optOutAgents?: ReadonlyArray<string>
}

const boot = async (host: HostOptions = {}) => {
	const hooks: Record<string, Handler> = {}
	const tools: Record<string, ToolDef> = {}
	const rpc: Record<string, RpcHandler> = {}
	const emitted: Array<{ readonly name: string; readonly data: unknown }> = []
	const lookups: Array<string> = []
	const data = new Map<string, unknown>(Object.entries(host.storage ?? {}))
	const sessions = host.sessions ?? { s1: ROOT }

	const context = {
		options: host.options ?? {},
		session: {
			get: ({ sessionID }: { readonly sessionID: string }) => {
				lookups.push(sessionID)
				const directory = sessions[sessionID]
				return directory === undefined
					? Effect.fail(new Error('no such session'))
					: Effect.succeed({ location: { directory } })
			},
			create: () => Effect.succeed({ id: 'child' }),
			prompt: () => Effect.succeed(undefined),
			wait: () => Effect.succeed(undefined),
			hook: () => Effect.succeed(undefined)
		},
		storage: {
			get: (key: string) =>
				host.dieOn?.(key) === true ? Effect.die(new Error(`storage died on ${key}`)) : Effect.sync(() => data.get(key)),
			set: (key: string, value: unknown) => Effect.sync(() => void data.set(key, value))
		},
		skill: { transform: () => Effect.succeed(undefined) },
		tool: {
			transform: (f: (editor: { add: (tool: ToolDef) => void }) => void) => {
				f({ add: (tool) => void (tools[tool.name] = tool) })
				return Effect.succeed(undefined)
			},
			hook: (name: string, handler: Handler) => {
				hooks[name] = handler
				return Effect.succeed(undefined)
			}
		},
		rpc: {
			register: (_definition: unknown, handlers: Record<string, RpcHandler>) => {
				Object.assign(rpc, handlers)
				return Effect.succeed({
					events: {
						emit: (name: string, payload: unknown) => Effect.sync(() => void emitted.push({ name, data: payload }))
					}
				})
			}
		},
		event: { subscribe: () => Stream.empty },
		agent: {
			transform: (f: (draft: { list: () => ReadonlyArray<unknown> }) => void) => {
				f({
					list: () =>
						(host.optOutAgents ?? []).map((id) => ({
							id,
							request: { body: { 'opencode-effect-harness': false } },
							permissions: []
						}))
				})
				return Effect.succeed(undefined)
			}
		},
		app: {}, aisdk: {}, catalog: {}, command: {}, integration: {},
		mcp: {}, plugin: {}, reference: {}, shell: {}, websearch: {}
	}

	await Effect.runPromise(Effect.scoped(plugin.effect(context as never) as Effect.Effect<void, never>))

	const callIds = { next: 0 }
	const nextId = () => `call-${String((callIds.next += 1))}`

	/** Run execute.before; resolves to the block message, or undefined when allowed. */
	const before = async (event: { readonly tool: string; readonly input: unknown; readonly agent?: string; readonly sessionID?: string }) => {
		const handler = hooks['execute.before']
		if (handler === undefined) throw new Error('execute.before not registered')
		const exit = await Effect.runPromise(
			Effect.exit(
				handler({ agent: 'build', sessionID: 's1', messageID: 'm1', id: nextId(), ...event })
			)
		)
		return Exit.isFailure(exit) ? Cause.pretty(exit.cause) : undefined
	}

	const write = (path: string, content: string, extra: { readonly agent?: string; readonly sessionID?: string } = {}) =>
		before({ tool: 'write', input: { path, content }, ...extra })

	/** Full skill-tool call: before + after (completed unless stated). */
	const loadSkill = async (id: string, status: 'completed' | 'error' = 'completed') => {
		const callId = nextId()
		const base = { tool: 'skill', agent: 'build', sessionID: 's1', messageID: 'm1', id: callId, input: { id } }
		await Effect.runPromise(hooks['execute.before']?.(base) ?? Effect.void)
		await Effect.runPromise(
			hooks['execute.after']?.(status === 'completed' ? { ...base, status, result: {} } : { ...base, status, error: {} }) ?? Effect.void
		)
	}

	const callTool = (name: string, input: unknown, sessionID = 's1') => {
		const tool = tools[name]
		if (tool === undefined) throw new Error(`tool ${name} not registered`)
		return Effect.runPromise(tool.execute(input, { sessionID }))
	}

	const callRpc = (method: string, input: unknown) => {
		const handler = rpc[method]
		if (handler === undefined) throw new Error(`rpc ${method} not registered`)
		return Effect.runPromise(handler(input, { error: (type, message) => ({ type, message }) }))
	}

	/** The TUI's client, structurally, backed by the real server handlers. */
	const tuiClient: ModeClient = {
		status: (input) => callRpc('status', input),
		toggle: (input) => callRpc('toggle', input)
	}

	return { write, before, loadSkill, callTool, callRpc, tuiClient, emitted, lookups }
}

const expectBlocked = (outcome: string | undefined, fragment = 'harness') => {
	expect(outcome).toBeDefined()
	expect(outcome).toContain(fragment)
}

describe('control: an enabled harness still blocks', () => {
	it('a strict agent writing .ts Effect code with 0/4 skills is blocked', async () => {
		const host = await boot()
		expectBlocked(await host.write('src/__probe__.ts', EFFECT_TS), 'introduces Effect code')
	})

	it('the same strict agent writing the markdown table is not blocked', async () => {
		const host = await boot()
		const table = '| Improvement | Effect |\n|---|---|\n| Batch signatures | one notary signature per tick |\n'
		expect(await host.write('docs/__probe__.md', table)).toBeUndefined()
	})

	it('an evaluation that throws fails closed', async () => {
		const host = await boot({ dieOn: (key) => key.includes('/skills/') })
		expectBlocked(await host.write('src/__probe__.ts', EFFECT_TS), 'evaluation failed (fail-closed)')
	})

	it('an unresolvable location fails closed for a strict agent, not for others', async () => {
		const host = await boot({ sessions: {} })
		expectBlocked(await host.write('src/__probe__.ts', EFFECT_TS), 'cannot resolve session location')
		expect(await host.write('src/__probe__.ts', EFFECT_TS, { agent: 'plan' })).toBeUndefined()
	})

	it('the project-root containment check is unchanged while enabled', async () => {
		const host = await boot()
		expectBlocked(await host.write('/tmp/__probe__.md', 'notes'), 'escapes project root')
	})
})

describe('disabled by the plugin option harness.enabled: false', () => {
	const options = { harness: { enabled: false } }

	it('does not block, and never resolves the location', async () => {
		const host = await boot({ options })
		expect(await host.write('src/__probe__.ts', EFFECT_TS)).toBeUndefined()
		expect(host.lookups).toEqual([])
	})

	it('does not block when the location cannot be resolved', async () => {
		const host = await boot({ options, sessions: {} })
		expect(await host.write('src/__probe__.ts', EFFECT_TS)).toBeUndefined()
	})

	it('does not block when evaluation would throw', async () => {
		const host = await boot({ options, dieOn: () => true })
		expect(await host.write('src/__probe__.ts', EFFECT_TS)).toBeUndefined()
	})

	it('leaves every other blocking path open (shell, patch, project root)', async () => {
		const host = await boot({ options, sessions: {} })
		expect(await host.before({ tool: 'bash', input: { command: 'git reset --hard' } })).toBeUndefined()
		expect(await host.before({ tool: 'apply_patch', input: { patchText: '' } })).toBeUndefined()
		expect(await host.write('/tmp/__probe__.ts', EFFECT_TS)).toBeUndefined()
	})
})

describe('disabled for one agent by the request.body opt-out', () => {
	const optOutAgents = ['build']

	it('does not block the opted-out strict agent, and never resolves the location', async () => {
		const host = await boot({ optOutAgents })
		expect(await host.write('src/__probe__.ts', EFFECT_TS)).toBeUndefined()
		expect(host.lookups).toEqual([])
	})

	it('does not block when the location cannot be resolved', async () => {
		const host = await boot({ optOutAgents, sessions: {} })
		expect(await host.write('src/__probe__.ts', EFFECT_TS)).toBeUndefined()
	})

	it('does not block when evaluation would throw', async () => {
		const host = await boot({ optOutAgents, dieOn: () => true })
		expect(await host.write('src/__probe__.ts', EFFECT_TS)).toBeUndefined()
	})

	it('leaves every other blocking path open (shell, patch, project root)', async () => {
		const host = await boot({ optOutAgents, sessions: {} })
		expect(await host.before({ tool: 'bash', input: { command: 'git reset --hard' } })).toBeUndefined()
		expect(await host.before({ tool: 'apply_patch', input: { patchText: '' } })).toBeUndefined()
		expect(await host.write('/tmp/__probe__.ts', EFFECT_TS)).toBeUndefined()
	})

	it('other strict agents stay gated', async () => {
		const host = await boot({ optOutAgents, options: { harness: { strictAgents: ['build', 'other'] } } })
		expectBlocked(await host.write('src/__probe__.ts', EFFECT_TS, { agent: 'other' }), 'introduces Effect code')
	})
})

describe('disabled for a directory by harness_toggle', () => {
	it('stops the gate; toggling again re-enables it', async () => {
		const host = await boot()
		expect(await host.callTool('harness_toggle', { enabled: false })).toMatchObject({
			output: expect.stringContaining('disabled')
		})
		expect(await host.write('src/__probe__.ts', EFFECT_TS)).toBeUndefined()
		await host.callTool('harness_toggle', {})
		expectBlocked(await host.write('src/__probe__.ts', EFFECT_TS), 'introduces Effect code')
	})

	it('does not block when evaluation would throw', async () => {
		const host = await boot({ dieOn: (key) => key.includes('/skills/') })
		await host.callTool('harness_toggle', { enabled: false })
		expect(await host.write('src/__probe__.ts', EFFECT_TS)).toBeUndefined()
	})

	it('leaves every other blocking path open (shell, patch, project root)', async () => {
		const host = await boot()
		await host.callTool('harness_toggle', { enabled: false })
		expect(await host.before({ tool: 'bash', input: { command: 'git reset --hard' } })).toBeUndefined()
		expect(await host.before({ tool: 'apply_patch', input: { patchText: '' } })).toBeUndefined()
		expect(await host.write('/tmp/__probe__.ts', EFFECT_TS)).toBeUndefined()
	})

	it('covers subdirectories: a parent toggle disables a session in a child directory', async () => {
		const host = await boot({ sessions: { parent: ROOT, child: GRANDCHILD } })
		await host.callTool('harness_toggle', { enabled: false }, 'parent')
		expect(await host.write('src/__probe__.ts', EFFECT_TS, { sessionID: 'child' })).toBeUndefined()
	})

	it('an unresolvable location keeps fail-closed (the per-directory mode cannot be read)', async () => {
		const host = await boot({ sessions: { s1: ROOT } })
		await host.callTool('harness_toggle', { enabled: false })
		expectBlocked(await host.write('src/__probe__.ts', EFFECT_TS, { sessionID: 'unknown' }), 'harness.enabled to false')
	})
})

describe('TUI toggle (HarnessModeRpc) drives the same mode', () => {
	it('toggle changes hook behaviour and is announced to TUIs', async () => {
		const host = await boot()
		expect(await host.callRpc('toggle', { directory: ROOT })).toEqual({ directory: ROOT, enabled: false, source: ROOT })
		expect(await host.write('src/__probe__.ts', EFFECT_TS)).toBeUndefined()
		expect(host.emitted).toEqual([{ name: 'changed', data: { directory: ROOT, enabled: false, source: ROOT } }])
		await host.callRpc('toggle', { directory: ROOT })
		expectBlocked(await host.write('src/__probe__.ts', EFFECT_TS), 'introduces Effect code')
	})

	it('harness_toggle and the TUI read one setting', async () => {
		const host = await boot()
		await host.callTool('harness_toggle', { enabled: false })
		expect(await host.callRpc('status', { directory: CHILD })).toEqual({ directory: CHILD, enabled: false, source: ROOT })
	})

	it('footer state follows the server, including inheritance and child overrides', async () => {
		const host = await boot()
		expect(footerText(await refreshLabel(host.tuiClient, CHILD))).toBe('● harness active')
		const outcome = await toggleMode(host.tuiClient, ROOT)
		expect(outcome).toMatchObject({ label: 'disabled', variant: 'success' })
		expect(footerText(await refreshLabel(host.tuiClient, CHILD))).toBe('○ harness disabled')
		await host.callRpc('toggle', { directory: CHILD, enabled: true })
		expect(footerText(await refreshLabel(host.tuiClient, GRANDCHILD))).toBe('● harness active')
		expect(footerText(await refreshLabel(host.tuiClient, ROOT))).toBe('○ harness disabled')
	})

	it('rejects a malformed request with a typed error', async () => {
		const host = await boot()
		await expect(host.callRpc('toggle', { directory: '' })).rejects.toBeDefined()
	})
})

describe('skill-tool loads count toward the gate', () => {
	it('4 effect-* skills via the skill tool let a .ts Effect write pass', async () => {
		const host = await boot()
		await ['effect-error-handling', 'effect-testing', 'effect-pattern-matching', 'effect-schema-v4'].reduce(
			(chain, id) => chain.then(() => host.loadSkill(id)),
			Promise.resolve()
		)
		expect(await host.write('src/__probe__.ts', EFFECT_TS)).toBeUndefined()
		expect(await host.callTool('harness_skill_stats', {})).toMatchObject({
			output: expect.stringContaining('loaded effect-* skills (4)')
		})
	})

	it('3 do not; failed calls and non-effect skills are not credited', async () => {
		const host = await boot()
		await ['effect-error-handling', 'effect-testing', 'effect-pattern-matching'].reduce(
			(chain, id) => chain.then(() => host.loadSkill(id)),
			Promise.resolve()
		)
		await host.loadSkill('effect-schema-v4', 'error')
		await host.loadSkill('opencode')
		const outcome = await host.write('src/__probe__.ts', EFFECT_TS)
		expectBlocked(outcome, '3/4')
	})
})
