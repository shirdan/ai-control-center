import { GoogleGenAI } from "@google/genai";

import type {
    AgentAdapter,
    AgentResponse
} from "./types";

const apiKey =
    process.env.GEMINI_API_KEY;

if (!apiKey) {
    throw new Error(
        "GEMINI_API_KEY is not set."
    );
}

const ai = new GoogleGenAI({
    apiKey
});

export const geminiAgent: AgentAdapter = {

    id: "gemini",

    name: "Gemini",

    async run(
        question: string,
        selectedModel?: string
    ): Promise<AgentResponse> {

        const start = Date.now();

        const model =
            selectedModel ||
            "gemini-3.8-flash";

        try {

            const interaction =
                await ai.interactions.create({
                    model,
                    input: question
                });

            return {
                agent: "Gemini",
                response:
                    interaction.output_text,
                elapsedMs:
                    Date.now() - start,
                real: true,
                model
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
                real: true,
                model,
                error:
                    "Gemini request failed."
            };
        }
    }
};