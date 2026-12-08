import { Effect, Option } from 'effect'
import { describe, expect, it } from 'vitest'

import { projectKeyOf } from 'opencode-harness-shared/Refs.ts'

import { ancestorsOf, ModeState } from './State.ts'

const memoryStorage = (initial: Record<string, unknown> = {}) => {
	const data = new Map<string, unknown>(Object.entries(initial))
	return {
		data,
		get: (key: string) => Effect.sync(() => data.get(key)),
		set: (key: string, value: unknown) => Effect.sync(() => void data.set(key, value))
	}
}

const run = <A, E>(effect: Effect.Effect<A, E>) => Effect.runPromise(effect)

describe('ancestorsOf', () => {
	it('lists the directory itself, then each ancestor up to the root', () => {
		expect(ancestorsOf('/workspaces/typescript-node/bend-kindelia')).toEqual([
			'/workspaces/typescript-node/bend-kindelia',
			'/workspaces/typescript-node',
			'/workspaces',
			'/'
		])
	})

	it('keeps the exact input first (trailing slash) and handles the root', () => {
		expect(ancestorsOf('/a/b/')).toEqual(['/a/b/', '/a', '/'])
		expect(ancestorsOf('/')).toEqual(['/'])
	})
})

describe('ModeState — nearest-ancestor lookup', () => {
	const parent = '/workspaces/typescript-node'
	const child = '/workspaces/typescript-node/bend-kindelia'

	it('no setting anywhere ⇒ enabled (default)', async () => {
		const mode = ModeState.make(memoryStorage())
		const resolution = await run(mode.resolve(child))
		expect(resolution.enabled).toBe(true)
		expect(Option.isNone(resolution.source)).toBe(true)
	})

	it('parent off ⇒ child off (and the parent is named as the source)', async () => {
		const mode = ModeState.make(memoryStorage())
		await run(mode.set({ directory: parent, enabled: false }))
		const resolution = await run(mode.resolve(child))
		expect(resolution.enabled).toBe(false)
		expect(resolution.source).toEqual(Option.some(parent))
		expect(await run(mode.enabled(parent))).toBe(false)
	})

	it('child on overrides parent off, for the child subtree only', async () => {
		const mode = ModeState.make(memoryStorage())
		await run(mode.set({ directory: parent, enabled: false }))
		await run(mode.set({ directory: child, enabled: true }))
		expect(await run(mode.enabled(child))).toBe(true)
		expect(await run(mode.enabled(`${child}/src`))).toBe(true)
		expect(await run(mode.enabled(parent))).toBe(false)
		expect(await run(mode.enabled(`${parent}/other`))).toBe(false)
	})

	it('a child setting does not leak to its parent', async () => {
		const mode = ModeState.make(memoryStorage())
		await run(mode.set({ directory: child, enabled: false }))
		expect(await run(mode.enabled(parent))).toBe(true)
	})

	it('reads settings stored before this change (same key, old value shape) without migration', async () => {
		const legacyKey = `opencode-effect-harness/mode/${projectKeyOf(parent)}`
		const storage = memoryStorage({ [legacyKey]: { enabled: false, updatedAt: '2026-10-01T00:00:00.000Z' } })
		const mode = ModeState.make(storage)
		expect(ModeState.keyFor(parent)).toBe(legacyKey)
		expect(await run(mode.enabled(parent))).toBe(false)
		expect(await run(mode.enabled(child))).toBe(false)
		expect(storage.data.get(legacyKey)).toEqual({ enabled: false, updatedAt: '2026-10-01T00:00:00.000Z' })
	})

	it('writes exactly the directory key, with the directory recorded', async () => {
		const storage = memoryStorage()
		const mode = ModeState.make(storage)
		await run(mode.set({ directory: child, enabled: false }))
		expect([...storage.data.keys()]).toEqual([ModeState.keyFor(child)])
		expect(storage.data.get(ModeState.keyFor(child))).toMatchObject({ enabled: false, directory: child })
	})
})
