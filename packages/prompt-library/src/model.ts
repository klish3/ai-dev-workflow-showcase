/**
 * The one place the default model is named. Every prompt uses it unless its
 * `modelConfig.model` says otherwise, so changing tier is a one-line edit.
 */
export const DEFAULT_MODEL = 'claude-opus-5-5';

/**
 * Non-streaming requests stay comfortably inside SDK timeouts at this size,
 * and it leaves room for thinking, which counts toward `max_tokens`.
 */
export const DEFAULT_MAX_TOKENS = 16_000;

/**
 * Beta flag for server-side refusal fallback. With `fallbacks: "default"` a
 * request the model declines for policy reasons is retried on the model's
 * server-defined fallback inside the same call.
 */
export const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
