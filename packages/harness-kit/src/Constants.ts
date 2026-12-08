/** Markdown files that are documentation, not pattern detectors. */
export const SKIPPED_FILES = ['CLAUDE', 'AGENTS', 'GEMINI', 'README'];

export const PATTERNS_DIR = 'patterns';
export const SKILLS_DIR = 'skills';
export const GUIDANCE_DIR = 'guidance';

// Effect-code detection lives in `EffectCode.ts` (`isEffectSourcePath`,
// `containsEffectCode`). The former `EFFECT_CODE_RE` matched the bare word
// `Effect` in any file, which gated markdown prose.

/** Minimum distinct effect-* skills required before writing Effect code.
 * Upstream source pins 4 while its README says 5; the executable constant is
 * the compatibility baseline and is exposed as a plugin option. */
export const MIN_EFFECT_SKILLS = 4;

/** Effect-smol repository for the version-compatible reference clone. */
export const GITHUB_REPO = 'https://github.com/Effect-TS/effect-smol.git';
