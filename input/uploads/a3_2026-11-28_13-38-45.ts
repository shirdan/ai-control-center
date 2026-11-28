import type {
    AgentInput,
    AgentResponse
} from "../types";

import { geminiAgent } from "../gemini";

// ------------------------------------------------------------
// A3 — GEMINI INPUT MODULE
// ------------------------------------------------------------

export const a3Input: AgentInput = {

    id: "a3",

    async execute(
        question: string,
        model?: string
    ): Promise<AgentResponse> {

        return await geminiAgent.run(
            question,
            model
        );

    }

};
