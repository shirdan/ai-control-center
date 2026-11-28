export type AgentStatus =
    | "online"
    | "offline"
    | "error"
    | "not-configured";

export type AgentModel = {
    id: string;
    name: string;
    costTier: string;
    enabled: boolean;
};

export type AgentResponse = {
    agent: string;
    response: string;
    elapsedMs: number;
    real: boolean;
    model?: string;
    error?: string;
};

export type AgentAdapter = {
    id: string;
    name: string;

    run(
        question: string,
        model?: string
    ): Promise<AgentResponse>;
};

// ------------------------------------------------------------
// INDEPENDENT AGENT INPUT
// ------------------------------------------------------------

export type AgentInput = {
    id: string;

    execute(
        question: string,
        model?: string
    ): Promise<AgentResponse>;
};
