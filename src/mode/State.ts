/**
 * ModeState — Ref-backed harness mode with per-directory storage persistence.
 * Disabling stops header/gate/feedback but telemetry keeps running (parity
 * invariant). Storage failures surface as a typed error instead of being
 * silently ignored (audit finding: swallowed mode persistence).
 *
 * Scope: a setting is stored for ONE directory and covers its subtree.
 *  - storage key: `opencode-effect-harness/mode/<fnv1a(directory)>`, value
 *    `{ enabled, directory, updatedAt }`. The key format is unchanged from
 *    the per-project version (`projectKeyOf(directory)` is the same hash), so
 *    settings stored before this change stay readable without migration.
 *  - lookup: walk from the directory itself up through its ancestors to the
 *    filesystem root; the NEAREST directory with a stored boolean wins. With
 *    no setting anywhere on that path the harness is enabled.
 *  - `set` writes the directory's own key, so a toggle in a subdirectory
 *    overrides its parent for that subtree only.
 */
import { Context, Effect, Layer, Option, Ref, Schema } from 'effect';

import { projectKeyOf } from 'opencode-harness-shared/Refs.ts';

export class ModePersistenceError extends Schema.TaggedError<ModePersistenceError>()(
	'ModePersistenceError',
	{ projectKey: Schema.String, reason: Schema.String }
) {}

export interface HostStorage {
	get(key: string): Effect.Effect<unknown>;
	set(key: string, value: unknown): Effect.Effect<void>;
}

/** Parent directory, or None at the root / for a single relative segment. */
const parentOf = (directory: string): Option.Option<string> => {
	const trimmed = directory.replace(/[\\/]+$/, '');
	const cut = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
	if (cut < 0) return Option.none();
	if (cut === 0) return trimmed.length > 1 ? Option.some(trimmed.slice(0, 1)) : Option.none();
	return Option.some(trimmed.slice(0, cut));
};

/**
 * The directory itself (exact string, so existing keys match) followed by its
 * ancestors up to the root: `/a/b` → [`/a/b`, `/a`, `/`].
 */
export const ancestorsOf = (directory: string): ReadonlyArray<string> =>
	Option.match(parentOf(directory), {
		onNone: () => [directory],
		onSome: (parent) => (parent === directory ? [directory] : [directory, ...ancestorsOf(parent)])
	});

export namespace ModeState {
	export interface Resolution {
		readonly enabled: boolean;
		/** Directory whose stored setting decided; None = no setting, default. */
		readonly source: Option.Option<string>;
	}

	export interface Interface {
		/** Effective mode for a directory (nearest stored ancestor wins). */
		enabled(directory: string): Effect.Effect<boolean>;
		resolve(directory: string): Effect.Effect<Resolution>;
		/** Store a setting for exactly this directory (covers its subtree). */
		set(input: {
			readonly directory: string;
			readonly enabled: boolean;
		}): Effect.Effect<boolean, ModePersistenceError>;
	}

	export class Tag extends Context.Service<Tag, Interface>()(
		'opencode-effect-harness/opencode/ModeState'
	) {}

	export const keyFor = (directory: string): string =>
		`opencode-effect-harness/mode/${projectKeyOf(directory)}`;

	interface StoredMode {
		readonly enabled?: unknown;
	}

	export const make = (storage: HostStorage): Interface => {
		/** Stored setting per directory key: Some(boolean) or None (nothing stored). */
		const cache: Ref.Ref<Map<string, Option.Option<boolean>>> = Effect.runSync(
			Ref.make(new Map<string, Option.Option<boolean>>())
		);

		const storedAt = (directory: string): Effect.Effect<Option.Option<boolean>> =>
			Effect.gen(function*() {
				const key = keyFor(directory);
				const cached = yield* Ref.get(cache).pipe(Effect.map((m) => m.get(key)));
				if (cached !== undefined) return cached;
				const raw = yield* storage.get(key).pipe(
					Effect.orElseSucceed(() => undefined)
				);
				const stored = raw as StoredMode | undefined;
				const value =
					typeof stored?.enabled === 'boolean'
						? Option.some(stored.enabled)
						: Option.none<boolean>();
				yield* Ref.update(cache, (m) => new Map(m).set(key, value));
				return value;
			});

		/** Nearest stored setting along `chain` (self first), or the default. */
		const nearest = (chain: ReadonlyArray<string>): Effect.Effect<Resolution> => {
			const [head, ...rest] = chain;
			if (head === undefined) return Effect.succeed({ enabled: true, source: Option.none() });
			return Effect.flatMap(storedAt(head), (value) =>
				Option.match(value, {
					onNone: () => nearest(rest),
					onSome: (enabled) => Effect.succeed({ enabled, source: Option.some(head) })
				})
			);
		};

		const resolve = (directory: string): Effect.Effect<Resolution> =>
			nearest(ancestorsOf(directory));

		return {
			enabled: (directory) => Effect.map(resolve(directory), (r) => r.enabled),
			resolve,
			set: ({ directory, enabled }) =>
				Effect.gen(function*() {
					const key = keyFor(directory);
					yield* storage
						.set(key, { enabled, directory, updatedAt: new Date().toISOString() })
						.pipe(
							Effect.mapError(() =>
								new ModePersistenceError({
									projectKey: projectKeyOf(directory),
									reason: 'storage write failed'
								})
							)
						);
					yield* Ref.update(cache, (m) => new Map(m).set(key, Option.some(enabled)));
					return enabled;
				})
		};
	};

	export const layerFrom = (storage: HostStorage): Layer.Layer<Tag> =>
		Layer.succeed(Tag, Tag.of(make(storage)));
}
