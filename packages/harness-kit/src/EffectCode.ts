/**
 * EffectCode — decides whether a prospective write carries Effect code.
 *
 * Two questions, answered separately so the gate holds no regexes of its own:
 *
 *  1. Can the target file contain Effect code at all? Only JS/TS source files
 *     can (`EFFECT_SOURCE_EXTENSIONS`). Prose (markdown, text), data (JSON,
 *     YAML) and every other file type never can, so the word "Effect" in a
 *     README table is not a signal.
 *  2. Does the source contain Effect code? Comments are stripped first, then
 *     code-level signals are matched — never the bare word `Effect`:
 *       - a module reference to `effect`, `effect/…` or `@effect/…` through
 *         `import … from`, `export … from`, a side-effect `import '…'`,
 *         `require('…')` or a dynamic `import('…')`;
 *       - `Effect.` followed by an identifier (`Effect.gen`, `Effect.succeed`),
 *         which covers files that receive `Effect` from a local barrel;
 *       - `Effect<` as a type.
 *     The last two are matched with string literals emptied as well, so a
 *     message such as `'Effect.gen failed'` is not a signal; the module
 *     reference keeps strings, because the specifier itself is a string.
 */

/** Lower-case extensions of the files that can contain Effect code. */
export const EFFECT_SOURCE_EXTENSIONS: ReadonlyArray<string> = [
	'.ts',
	'.tsx',
	'.mts',
	'.cts',
	'.js',
	'.jsx',
	'.mjs',
	'.cjs'
];

/** `x.d.ts` → `.ts`; dotfiles and extension-less names → `''`. */
const extensionOf = (filePath: string): string => {
	const base = filePath.split(/[\\/]/).at(-1) ?? '';
	const dot = base.lastIndexOf('.');
	return dot <= 0 ? '' : base.slice(dot).toLowerCase();
};

/** True when the path names a JS/TS source file (case-insensitive). */
export const isEffectSourcePath = (filePath: string): boolean =>
	EFFECT_SOURCE_EXTENSIONS.includes(extensionOf(filePath));

/**
 * One left-to-right lexical pass: line comments, block comments (an unclosed
 * one runs to the end), then single-, double- and back-quoted strings. A
 * comment marker inside a string is consumed by the string, and a quote inside
 * a comment by the comment, because the leftmost lexeme always wins.
 */
const LEXEME_RE =
	/\/\/[^\n\r]*|\/\*[\s\S]*?(?:\*\/|$)|'(?:\\[\s\S]|[^'\\\n\r])*'|"(?:\\[\s\S]|[^"\\\n\r])*"|`(?:\\[\s\S]|[^`\\])*`/g;

const isComment = (lexeme: string): boolean =>
	lexeme.startsWith('//') || lexeme.startsWith('/*');

/**
 * Comments replaced by a space; strings kept verbatim. One linear regex pass:
 * unlike `Matcher.stripComments` it does not keep indices aligned with the
 * source (the gate needs a yes/no answer, not spans), and it stays linear on
 * large files.
 */
export const stripSourceComments = (source: string): string =>
	source.replace(LEXEME_RE, (lexeme) => (isComment(lexeme) ? ' ' : lexeme));

/** Comments replaced by a space; every string literal emptied. */
const stripCommentsAndStrings = (source: string): string =>
	source.replace(LEXEME_RE, (lexeme) =>
		isComment(lexeme) ? ' ' : `${lexeme.charAt(0)}${lexeme.charAt(0)}`
	);

const EFFECT_SPECIFIER = String.raw`['"](?:effect(?:\/[^'"\s]*)?|@effect\/[^'"\s]+)['"]`;

/** `from '…'`, `import '…'`, `require('…')`, `import('…')` naming an Effect module. */
const EFFECT_MODULE_REFERENCE_RE = new RegExp(
	String.raw`(?:\bfrom|\bimport|\brequire\s*\(|\bimport\s*\()\s*${EFFECT_SPECIFIER}`
);

/** `Effect.gen`, `Effect . succeed`, `Effect<A, E>`. */
const EFFECT_USAGE_RE = /\bEffect\s*\.\s*[A-Za-z_$]|\bEffect\s*</;

/** True when JS/TS source text contains Effect code (see the module docs). */
export const containsEffectCode = (source: string): boolean =>
	EFFECT_MODULE_REFERENCE_RE.test(stripSourceComments(source)) ||
	EFFECT_USAGE_RE.test(stripCommentsAndStrings(source));
