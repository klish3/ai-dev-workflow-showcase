import { runLive, selfTest, type LiveOptions, type LiveSummary, type SelfTestProblem } from './eval.js';
import { adrFromConversation } from './prompts/adr-from-conversation.js';
import { anyClassification } from './prompts/any-classification.js';
import { anyToUnknown } from './prompts/any-to-unknown.js';
import { componentAudit } from './prompts/component-audit.js';
import { conventionalCommitFromDiff } from './prompts/conventional-commit-from-diff.js';
import { houseStyleReview } from './prompts/house-style-review.js';
import { reactFunctional } from './prompts/react-functional.js';
import { rtlForComponent } from './prompts/rtl-for-component.js';
import type { Prompt } from './types.js';

/**
 * A prompt with its input and output types closed over, so prompts of
 * different shapes can sit in one list and be evaluated uniformly.
 */
export type RegisteredPrompt = {
  readonly id: string;
  readonly version: string;
  readonly description: string;
  readonly caseCount: number;
  readonly selfTest: () => SelfTestProblem[];
  readonly runLive: (options: LiveOptions) => Promise<LiveSummary>;
};

function register<TInput, TOutput>(prompt: Prompt<TInput, TOutput>): RegisteredPrompt {
  return {
    id: prompt.id,
    version: prompt.version,
    description: prompt.description,
    caseCount: prompt.evalCases.length,
    selfTest: () => selfTest(prompt),
    runLive: (options) => runLive(prompt, options),
  };
}

/** Every prompt in the library. Adding a prompt means adding it here. */
export const registry: readonly RegisteredPrompt[] = [
  register(reactFunctional),
  register(anyToUnknown),
  register(rtlForComponent),
  register(componentAudit),
  register(adrFromConversation),
  register(conventionalCommitFromDiff),
  register(houseStyleReview),
  register(anyClassification),
];
