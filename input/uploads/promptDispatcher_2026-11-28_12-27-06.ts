import type {
    AgentInput,
    AgentResponse
} from "../agents/types";

import { a1Input } from "../agents/inputs/a1";
import { a2Input } from "../agents/inputs/a2";
import { a3Input } from "../agents/inputs/a3";
import { a4Input } from "../agents/inputs/a4";
import { a5Input } from "../agents/inputs/a5";
import { a6Input } from "../agents/inputs/a6";

// ------------------------------------------------------------
// REGISTER INDEPENDENT AGENT INPUT MODULES
// ------------------------------------------------------------

const agentInputs: Record<string, AgentInput> = {

    a1: a1Input,
	a2: a2Input,
    a3: a3Input,
	a4: a4Input,
	a5: a5Input,
	a6: a6Input

};

// ------------------------------------------------------------
// AGENT SELECTION
// ------------------------------------------------------------

type AgentSelection = {
    id: string;
    model?: string;
};

// ------------------------------------------------------------
// RESPONSE CALLBACK
// ------------------------------------------------------------

export type AgentResultHandler = (
    agentId: string,
    result: AgentResponse
) => Promise<void> | void;

// ------------------------------------------------------------
// NORMALIZE AGENT SELECTION
// ------------------------------------------------------------

function normalizeSelection(
    selection: unknown
): AgentSelection {

    if (typeof selection === "string") {

        return {
            id: selection
        };

    }

    if (
        typeof selection === "object" &&
        selection !== null &&
        "id" in selection
    ) {

        const item = selection as {
            id?: unknown;
            model?: unknown;
        };

        return {

            id:
                typeof item.id === "string"
                    ? item.id
                    : "unknown",

            model:
                typeof item.model === "string"
                    ? item.model
                    : undefined

        };

    }

    return {
        id: "unknown"
    };

}

// ------------------------------------------------------------
// PROMPT DISPATCHER
// ------------------------------------------------------------

export async function dispatchPrompt(
    question: string,
    selections: unknown[],
    onResult: AgentResultHandler
): Promise<void> {

    const tasks = selections.map(
        async (selection) => {

            const selected =
                normalizeSelection(selection);

            const agentId = selected.id;

            let result: AgentResponse;

            try {

                // ----------------------------------------
                // FIND INDEPENDENT INPUT MODULE
                // ----------------------------------------

                const input =
                    agentInputs[agentId];

                if (!input) {

                    result = {

                        agent: agentId,

                        response: "",

                        elapsedMs: 0,

                        real: false,

                        error:
                            `Agent ${agentId} does not have an input module registered yet.`

                    };

                }

                // ----------------------------------------
                // EXECUTE AGENT INDEPENDENTLY
                // ----------------------------------------

                else {

                    result = await input.execute(
                        question,
                        selected.model
                    );

                }

            } catch (error) {

                console.error(
                    `Agent ${agentId} execution error:`,
                    error
                );

                result = {

                    agent: agentId,

                    response: "",

                    elapsedMs: 0,

                    real: false,

                    error:
                        error instanceof Error
                            ? error.message
                            : "Agent execution failed."

                };

            }

            // ----------------------------------------
            // DELIVER THIS AGENT'S RESULT IMMEDIATELY
            // ----------------------------------------

            try {

                await onResult(
                    agentId,
                    result
                );

            } catch (error) {

                console.error(
                    `Agent ${agentId} delivery error:`,
                    error
                );

            }

        }
    );

    // Wait only for all independent tasks to finish.
    // Each result is delivered above as soon as it arrives.

    await Promise.all(tasks);

}
