import type {
    AgentAdapter,
    AgentResponse
} from "./types";

import {
    startBridge,
    sendPrompt
} from "./bot/copilot-signin-helper/bridge";

// ============================================================
// CONFIGURATION
// ============================================================

const MODEL_NAME = "Microsoft Copilot Web";

// Start the local extension bridge.
startBridge();

// ============================================================
// COPILOT ADAPTER
// ============================================================

export const copilotAgent: AgentAdapter = {

    id: "copilot",

    name: "Copilot",

    async run(
        question: string,
        selectedModel?: string
    ): Promise<AgentResponse> {

        const start = Date.now();

        try {

            const response = await sendPrompt(question);

            return {

                agent: "Copilot",

                response,

                elapsedMs: Date.now() - start,

                real: true,

                model: selectedModel || MODEL_NAME

            };

        } catch (error) {

            console.error(
                "Copilot error:",
                error
            );

            return {

                agent: "Copilot",

                response: "",

                elapsedMs: Date.now() - start,

                real: false,

                model: selectedModel || MODEL_NAME,

                error:
                    error instanceof Error
                        ? error.message
                        : "Copilot request failed."

            };

        }

    }

};