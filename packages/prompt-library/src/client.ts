import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import Anthropic from '@anthropic-ai/sdk';

/**
 * The slice of the SDK that `runPrompt` uses. Tests pass a fake with this
 * shape, so the request sent to the API is what gets asserted on.
 */
export type PromptClient = {
  readonly beta: {
    readonly messages: Pick<Anthropic['beta']['messages'], 'create'>;
  };
};

/**
 * Builds a real client. With no key given, the SDK resolves credentials from
 * the environment: ANTHROPIC_API_KEY, ANTHROPIC_AUTH_TOKEN, or a stored profile.
 */
export function createClient(options: { apiKey?: string } = {}): PromptClient {
  return options.apiKey === undefined ? new Anthropic() : new Anthropic({ apiKey: options.apiKey });
}

/**
 * Best-effort check that some credential is available, so tools can skip
 * cleanly instead of failing on the first request. An unset API key alone
 * does not mean there are no credentials.
 */
export function hasCredentials(env: NodeJS.ProcessEnv = process.env): boolean {
  const names = [
    'ANTHROPIC_API_KEY',
    'ANTHROPIC_AUTH_TOKEN',
    'ANTHROPIC_PROFILE',
    'ANTHROPIC_FEDERATION_RULE_ID',
  ];
  if (names.some((name) => (env[name] ?? '') !== '')) return true;
  return existsSync(join(homedir(), '.config', 'anthropic'));
}
