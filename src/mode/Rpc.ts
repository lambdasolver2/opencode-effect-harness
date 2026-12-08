/**
 * HarnessModeRpc — the one channel between the TUI and the server plugin for
 * the per-directory harness mode (`ModeState`). The server registers handlers
 * over its own storage (`ctx.rpc.register`); the TUI calls them through
 * `context.client.rpc(HarnessModeRpc)` and listens to `changed`. The TUI never
 * holds a copy of the mode, so `harness_toggle`, the TUI command and every
 * hook always agree.
 *
 * Schemas are plain JSON Schema and this module has type-only imports, so the
 * TUI bundle gains no runtime dependency from it.
 */
import type { Rpc } from '@opencode/schema/rpc';

const directoryProperty = {
	type: 'string',
	description: 'Absolute directory whose mode is read or set (a session or location directory).'
} as const;

/** `{ directory, enabled, source? }` — `source` is the directory whose setting decided. */
const statusSchema = {
	type: 'object',
	properties: {
		directory: { type: 'string' },
		enabled: { type: 'boolean' },
		source: { type: 'string' }
	},
	required: ['directory', 'enabled'],
	additionalProperties: false
} as const;

const failureData = {
	type: 'object',
	properties: { reason: { type: 'string' } },
	required: ['reason']
} as const;

export const HarnessModeRpc = {
	id: 'opencode.effect-harness.mode',
	methods: {
		status: {
			input: {
				type: 'object',
				properties: { directory: directoryProperty },
				required: ['directory'],
				additionalProperties: false
			},
			output: statusSchema,
			errors: { invalid_request: failureData }
		},
		toggle: {
			input: {
				type: 'object',
				properties: {
					directory: directoryProperty,
					enabled: { type: 'boolean', description: 'Target state; omit to flip the effective state.' }
				},
				required: ['directory'],
				additionalProperties: false
			},
			output: statusSchema,
			errors: { invalid_request: failureData, persistence_failed: failureData }
		}
	},
	events: { changed: { schema: statusSchema } }
} as const satisfies Rpc.PortableDefinition;
