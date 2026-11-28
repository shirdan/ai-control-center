import type {
    AgentAdapter,
    AgentResponse
} from "./types";

import {
    startBridge,
    sendPrompt
} from "./bot/claude-google-signin/bridge";

// ============================================================
// CONFIGURATION
// ============================================================

const MODEL_NAME = "Claude Web";

// Serialize requests to the shared Claude browser session.
let requestQueue: Promise<void> = Promise.resolve();

// ============================================================
// CLAUDE ADAPTER
// ============================================================

export const claudeAgent: AgentAdapter = {

    id: "claude",

    name: "Claude",

    async run(
        question: string,
        selectedModel?: string
    ): Promise<AgentResponse> {

        const start = Date.now();

        // Queue the prompt.
        const operation = requestQueue.then(
            async () => {

                return await sendPrompt(question);

            }
        );

        // Keep the queue running even if a request fails.
        requestQueue = operation.then(
            () => undefined,
            () => undefined
        );

        try {

            const response = await operation;

            return {

                agent: "Claude",

                response,

                elapsedMs:
                    Date.now() - start,

                real: true,

                model:
                    selectedModel ||
                    MODEL_NAME

            };

        } catch (error) {

            console.error(
                "Claude error:",
                error
            );

            return {

                agent: "Claude",

                response: "",

                elapsedMs:
                    Date.now() - start,

                real: false,

                model:
                    selectedModel ||
                    MODEL_NAME,

                error:
                    error instanceof Error
                        ? error.message
                        : "Claude request failed."

            };

        }

    }

};

// ============================================================
// START CLAUDE BRIDGE
// ============================================================

startBridge().catch(console.error);