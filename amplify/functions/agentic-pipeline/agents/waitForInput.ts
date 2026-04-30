import { interrupt } from '@langchain/langgraph';
import type { PipelineState } from '../graph/state';

/**
 * Thin node that only calls interrupt() to pause the graph and wait for user input.
 * Separated from the Intent Refiner so that the LLM call doesn't re-execute on resume
 * (LangGraph re-runs the entire node function when resuming from interrupt).
 */
export async function waitForInputNode(
  state: typeof PipelineState.State,
): Promise<Partial<typeof PipelineState.State>> {
  const userAnswer = interrupt({ question: state.pendingQuestion });

  return {
    pendingUserMessages: [userAnswer as string],
    pendingQuestion: null,
  };
}
