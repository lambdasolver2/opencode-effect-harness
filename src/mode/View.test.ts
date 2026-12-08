import { describe, expect, it } from 'vitest'

import {
	directoryFor,
	footerText,
	isModeStatus,
	refreshLabel,
	toggleMessage,
	toggleMode,
	type ModeClient
} from './View.ts'

const client = (answers: {
	readonly status?: () => Promise<unknown>
	readonly toggle?: () => Promise<unknown>
}): ModeClient => ({
	status: () => answers.status?.() ?? Promise.reject(new Error('no status')),
	toggle: () => answers.toggle?.() ?? Promise.reject(new Error('no toggle'))
})

describe('mode view — footer', () => {
	it('shows the real state, never a hard-coded "active"', () => {
		expect(footerText('active')).toBe('● harness active')
		expect(footerText('disabled')).toBe('○ harness disabled')
		expect(footerText('unknown')).toBe('◌ harness …')
	})

	it('maps the server answer to the footer label', async () => {
		const on = client({ status: () => Promise.resolve({ directory: '/p', enabled: true }) })
		const off = client({ status: () => Promise.resolve({ directory: '/p', enabled: false, source: '/' }) })
		expect(await refreshLabel(on, '/p')).toBe('active')
		expect(await refreshLabel(off, '/p')).toBe('disabled')
	})

	it('reads an unreachable server or a malformed answer as unknown', async () => {
		expect(await refreshLabel(client({}), '/p')).toBe('unknown')
		expect(await refreshLabel(client({ status: () => Promise.resolve({ enabled: 'no' }) }), '/p')).toBe('unknown')
	})
})

describe('mode view — toggle', () => {
	it('reports the new state, and where an inherited setting lives', async () => {
		const outcome = await toggleMode(
			client({ toggle: () => Promise.resolve({ directory: '/p/a', enabled: false, source: '/p/a' }) }),
			'/p/a'
		)
		expect(outcome).toEqual({ label: 'disabled', message: 'Harness disabled for /p/a', variant: 'success' })
		expect(toggleMessage({ directory: '/p/a', enabled: false, source: '/p' })).toBe(
			'Harness disabled for /p/a (setting at /p)'
		)
	})

	it('surfaces an RPC failure as an error toast, not a fake state', async () => {
		const outcome = await toggleMode(client({ toggle: () => Promise.reject({ message: 'rpc.unavailable' }) }), '/p')
		expect(outcome).toEqual({ label: 'unknown', message: 'Harness toggle unavailable: rpc.unavailable', variant: 'error' })
	})

	it('validates answers and picks the first usable directory', () => {
		expect(isModeStatus({ directory: '/p', enabled: true })).toBe(true)
		expect(isModeStatus({ directory: '/p' })).toBe(false)
		expect(directoryFor(undefined, '', '/loc', '/default')).toBe('/loc')
		expect(directoryFor('/session', '/loc')).toBe('/session')
		expect(directoryFor(undefined)).toBe('')
	})
})
