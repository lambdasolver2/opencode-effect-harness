/**
 * Gate rule — blocks prospective writes that introduce framework code until
 * enough distinct skills are loaded.
 *
 * Preserved semantics (upstream parity + normative corrections):
 *  - prospective projection: deletion-only changes leaving no framework code pass
 *  - pending in-flight reads count alongside confirmed loads
 *  - strict ONLY for configured agents; everyone else is advisory
 *  - a projection that cannot produce authoritative content is handled by the
 *    explicit `failClosed` policy — never by silently allowing the write
 *
 * Scope of the check (`EffectCode.ts`):
 *  - only JS/TS source files are gated. A write whose path names any other
 *    file type (markdown, text, JSON, YAML, …) yields no decision at all — not
 *    even under `failClosed`, because no projection outcome could make such a
 *    file Effect code. An intent without a path keeps the content check.
 *  - inside source files, code-level signals count (Effect module references,
 *    `Effect.<member>`, `Effect<…>`) after comments are stripped; the bare
 *    word `Effect` does not.
 */
import type { Schema } from 'effect';
import { Effect, Option } from 'effect';

import { Decision } from '../Decision.ts';
import { containsEffectCode, isEffectSourcePath } from '../EffectCode.ts';
import { Intent } from '../Intent.ts';
import { Input } from '../Input.ts';
import type * as Rule from './Rule.ts';

type DecisionValue = Schema.Schema.Type<typeof Decision.Value>;
type IntentValue = Schema.Schema.Type<typeof Intent.Value>;

export namespace Gate {
	export interface Options {
		readonly min: number;
		/** Strict mode applies only to these agents; all others are advisory. */
		readonly strictAgents: ReadonlyArray<string>;
		/** When projection is unavailable: true blocks, false allows explicitly. */
		readonly failClosed: boolean;
		readonly reason: (loaded: number) => Effect.Effect<string>;
		readonly loaded: (sessionId: string) => Effect.Effect<number>;
		readonly project: (
			cwd: string,
			intent: IntentValue
		) => Effect.Effect<Input.Value>;
	}

	const noDecisions: ReadonlyArray<DecisionValue> = [];

	const block = (reason: string): ReadonlyArray<DecisionValue> => [
		new Decision.BlockToolCall({ reason })
	];

	export const rule = (options: Options): Rule.ToolCall => ({
		id: 'gate',
		phase: 'toolCall',
		evaluate: (input) => {
			const strict =
				input.agent !== undefined && options.strictAgents.includes(input.agent);
			if (!strict) return Effect.succeed(noDecisions);

			const filePath = input.writeIntent.filePath;
			if (filePath !== undefined && !isEffectSourcePath(filePath)) {
				return Effect.succeed(noDecisions);
			}

			return Effect.flatMap(
				options.project(input.cwd, input.writeIntent),
				(projection) => {
					if (Option.isNone(projection.content)) {
						if (!options.failClosed) return Effect.succeed(noDecisions);
						return Effect.succeed(
							block(
								`harness gate: cannot verify this edit safely (${projection.projectionError ?? 'projection unavailable'}). ` +
									'Open the file to confirm the result, then retry.'
							)
						);
					}
					if (!containsEffectCode(projection.content.value)) {
						return Effect.succeed(noDecisions);
					}
					return Effect.flatMap(
						options.loaded(input.sessionId ?? ''),
						(loaded) =>
							loaded < options.min
								? Effect.map(options.reason(loaded), block)
								: Effect.succeed(noDecisions)
					);
				}
			);
		}
	});
}
