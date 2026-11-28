
import type {
    AgentAdapter,
    AgentResponse
} from "./types";

import {
    startBridge,
    sendPrompt
} from "./bot/gemini-signin-helper/bridge";

// ============================================================
// CONFIGURATION
// ============================================================

const MODEL_NAME = "Gemini Web";

// Serialize requests to the shared Gemini browser session.
let requestQueue: Promise<void> = Promise.resolve();

// ============================================================
// GEMINI ADAPTER
// ============================================================

export const geminiAgent: AgentAdapter = {

    id: "gemini",

    name: "Gemini",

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

                agent: "Gemini",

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
                "Gemini error:",
                error
            );

            return {

                agent: "Gemini",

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
                        : "Gemini request failed."

            };

        }

    }

};

// ============================================================
// START GEMINI BRIDGE
// ============================================================

startBridge().catch(console.error);
