import { describe, expect, it } from 'vitest'

import { containsEffectCode, isEffectSourcePath, stripSourceComments } from './EffectCode.ts'

describe('isEffectSourcePath', () => {
	it('accepts every JS/TS source extension, case-insensitively', () => {
		const sources = ['a.ts', 'a.tsx', 'a.mts', 'a.cts', 'a.js', 'a.jsx', 'a.mjs', 'a.cjs', 'x/y.d.ts', 'A.TS']
		expect(sources.filter(isEffectSourcePath)).toEqual(sources)
	})

	it('rejects prose, data and extension-less files', () => {
		const others = ['README.md', 'notes.txt', 'data.json', 'cfg.yaml', 'cfg.yml', 'Makefile', '.ts', 'x.ts.md', 'dir.ts/notes.md']
		expect(others.filter(isEffectSourcePath)).toEqual([])
	})

	it('reads the extension from the basename on POSIX and Windows paths', () => {
		expect(isEffectSourcePath('/abs/dir.md/src/x.ts')).toBe(true)
		expect(isEffectSourcePath('C:\\repo\\src\\x.ts')).toBe(true)
	})
})

describe('containsEffectCode', () => {
	it('detects Effect module references in every import form', () => {
		const sources = [
			"import { Effect } from 'effect'",
			'import { Schema } from "effect/Schema"',
			"import type { Layer } from 'effect'",
			"export { Effect } from 'effect'",
			"export * from '@effect/platform-node'",
			"import 'effect'",
			"const E = require('effect')",
			"const E = await import('@effect/sql')",
			"import * as S from '@effect/platform'"
		]
		expect(sources.filter(containsEffectCode)).toEqual(sources)
	})

	it('detects Effect.<member> and Effect<…> without an import', () => {
		expect(containsEffectCode('const p = Effect.gen(function* () {})')).toBe(true)
		expect(containsEffectCode('const p = Effect . succeed(1)')).toBe(true)
		expect(containsEffectCode('type P = Effect<number, never>')).toBe(true)
	})

	it('ignores the bare word, comments and non-Effect modules', () => {
		const sources = [
			'export const label = "Effect"',
			'// uses Effect later\nexport const x = 1',
			'/* import { Effect } from "effect"; Effect.gen */ export const x = 1',
			"import { thing } from 'effective'",
			"import { thing } from 'side-effect'",
			"import { thing } from '@effectful/core'",
			'const sideEffect = 1; myEffect.run()',
			"throw new Error('Effect.gen failed')"
		]
		expect(sources.filter(containsEffectCode)).toEqual([])
	})

	it('keeps comment markers that sit inside strings', () => {
		expect(containsEffectCode("const url = 'http://x'; import { Effect } from 'effect'")).toBe(true)
	})

	it('treats an unclosed block comment as running to the end', () => {
		expect(containsEffectCode("export const x = 1 /* import { Effect } from 'effect'")).toBe(false)
	})
})

describe('stripSourceComments', () => {
	it('blanks line and block comments and keeps strings', () => {
		expect(stripSourceComments("a // c\nb /* d */ 'e // f'")).toBe("a  \nb   'e // f'")
	})
})
