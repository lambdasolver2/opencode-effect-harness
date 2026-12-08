/**
 * Mode view — the TUI side of the harness mode, as plain functions over the
 * `HarnessModeRpc` client. The TUI renders and wires these; it keeps no mode
 * of its own: every label comes from the server's answer for a directory.
 *
 * No runtime imports: the TUI bundle stays as light as before.
 */

/** What the footer shows for one directory. `unknown` = no answer (yet). */
export type ModeLabel = 'active' | 'disabled' | 'unknown';

export interface ModeStatus {
	readonly directory: string;
	readonly enabled: boolean;
	/** Directory whose stored setting decided; absent = default (enabled). */
	readonly source?: string;
}

/** The two RPC methods the view needs (structurally `client.rpc(HarnessModeRpc)`). */
export interface ModeClient {
	readonly status: (input: { readonly directory: string }) => Promise<unknown>;
	readonly toggle: (input: { readonly directory: string }) => Promise<unknown>;
}

export interface ToggleOutcome {
	readonly label: ModeLabel;
	readonly message: string;
	readonly variant: 'success' | 'error';
}

export const isModeStatus = (value: unknown): value is ModeStatus =>
	typeof value === 'object' &&
	value !== null &&
	typeof Reflect.get(value, 'directory') === 'string' &&
	typeof Reflect.get(value, 'enabled') === 'boolean';

export const labelOf = (status: ModeStatus): ModeLabel =>
	status.enabled ? 'active' : 'disabled';

const FOOTER: Readonly<Record<ModeLabel, string>> = {
	active: '● harness active',
	disabled: '○ harness disabled',
	unknown: '◌ harness …'
};

export const footerText = (label: ModeLabel): string => FOOTER[label];

/** `Harness disabled for /a/b` (+ where the deciding setting lives, if elsewhere). */
export const toggleMessage = (status: ModeStatus): string => {
	const state = status.enabled ? 'enabled' : 'disabled';
	const inherited =
		status.source !== undefined && status.source !== status.directory
			? ` (setting at ${status.source})`
			: '';
	return `Harness ${state} for ${status.directory}${inherited}`;
};

/**
 * First usable directory, in priority order — callers pass the open session's
 * directory, then the TUI location's directory. `''` when none is known.
 */
export const directoryFor = (...candidates: ReadonlyArray<unknown>): string =>
	candidates.find((c): c is string => typeof c === 'string' && c.length > 0) ?? '';

const describe = (error: unknown): string => {
	const message =
		typeof error === 'object' && error !== null ? Reflect.get(error, 'message') : undefined;
	return typeof message === 'string' && message.length > 0 ? message : String(error);
};

/** Ask the server for a directory's effective mode; failures read as `unknown`. */
export const refreshLabel = (client: ModeClient, directory: string): Promise<ModeLabel> =>
	client.status({ directory }).then(
		(answer) => (isModeStatus(answer) ? labelOf(answer) : 'unknown'),
		() => 'unknown'
	);

/** Flip a directory's mode on the server; the outcome carries the toast text. */
export const toggleMode = (client: ModeClient, directory: string): Promise<ToggleOutcome> =>
	client.toggle({ directory }).then(
		(answer): ToggleOutcome =>
			isModeStatus(answer)
				? { label: labelOf(answer), message: toggleMessage(answer), variant: 'success' }
				: { label: 'unknown', message: 'Harness toggle: unexpected server answer', variant: 'error' },
		(error): ToggleOutcome => ({
			label: 'unknown',
			message: `Harness toggle unavailable: ${describe(error)}`,
			variant: 'error'
		})
	);
