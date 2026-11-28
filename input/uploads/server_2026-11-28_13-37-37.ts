import "dotenv/config";

import http from "http";

import {
    getAvailableAgents
} from "./agents/registry";

import {
    dispatchPrompt
} from "./dispatcher/promptDispatcher";

import {
    startConversation,
    appendUserMessage,
    appendAgentResponse,
    getRecentConversations
} from "./historyManager";

import { exec } from "child_process";
import path from "path";

const PORT = 3001;


// ------------------------------------------------------------
// CURRENT CONVERSATION
// ------------------------------------------------------------

let currentConversationId: string | null = null;


// ------------------------------------------------------------
// CORS
// ------------------------------------------------------------

const CORS_HEADERS = {

    "Access-Control-Allow-Origin":
        "http://localhost:5173",

    "Access-Control-Allow-Methods":
        "GET, POST, OPTIONS",

    "Access-Control-Allow-Headers":
        "Content-Type"

};


// ------------------------------------------------------------
// SERVER
// ------------------------------------------------------------

const server = http.createServer(
    async (req, res) => {


        // ----------------------------------------------------
        // CORS PREFLIGHT
        // ----------------------------------------------------

        if (req.method === "OPTIONS") {

            res.writeHead(
                204,
                CORS_HEADERS
            );

            res.end();

            return;
        }


        // ----------------------------------------------------
        // GET /api/agents
        // ----------------------------------------------------

        if (
            req.method === "GET" &&
            req.url === "/api/agents"
        ) {

            const agents =
                getAvailableAgents().map(
                    agent => ({
                        id: agent.id,
                        name: agent.name
                    })
                );


            res.writeHead(
                200,
                {
                    ...CORS_HEADERS,
                    "Content-Type":
                        "application/json"
                }
            );


            res.end(
                JSON.stringify({
                    agents
                })
            );

            return;
        }


        // ----------------------------------------------------
        // GET /api/conversation
        // ----------------------------------------------------

        if (
            req.method === "GET" &&
            req.url === "/api/conversation"
        ) {

            res.writeHead(
                200,
                {
                    ...CORS_HEADERS,
                    "Content-Type":
                        "application/json"
                }
            );


            res.end(
                JSON.stringify({
                    conversationId:
                        currentConversationId
                })
            );

            return;
        }


        // ----------------------------------------------------
        // GET /api/conversations
        //
        // Recent conversation summaries
        // ----------------------------------------------------

        if (
            req.method === "GET" &&
            req.url === "/api/conversations"
        ) {

            try {

                const conversations =
                    await getRecentConversations(20);


                res.writeHead(
                    200,
                    {
                        ...CORS_HEADERS,
                        "Content-Type":
                            "application/json"
                    }
                );


                res.end(
                    JSON.stringify({
                        conversations
                    })
                );

            } catch (error) {

                console.error(
                    "Conversation history error:",
                    error
                );


                res.writeHead(
                    500,
                    {
                        ...CORS_HEADERS,
                        "Content-Type":
                            "application/json"
                    }
                );


                res.end(
                    JSON.stringify({
                        error:
                            "Could not load conversations."
                    })
                );
            }


            return;
        }


        // ----------------------------------------------------
        // POST /api/agents
        //
        // Independent asynchronous agent execution
        // ----------------------------------------------------

        if (
            req.method === "POST" &&
            req.url === "/api/agents"
        ) {

            let body = "";


            req.on(
                "data",
                chunk => {

                    body += chunk;

                }
            );


            req.on(
                "end",
                async () => {

                    try {

                        const data =
                            JSON.parse(body);


                        const question =
                            data.question;


                        const agentSelections =
                            data.agents;


                        const requestedConversationId =
                            typeof data.conversationId === "string"
                                ? data.conversationId
                                : null;


                        // ----------------------------------------
                        // VALIDATE QUESTION
                        // ----------------------------------------

                        if (
                            !question ||
                            typeof question !== "string"
                        ) {

                            res.writeHead(
                                400,
                                {
                                    ...CORS_HEADERS,
                                    "Content-Type":
                                        "application/json"
                                }
                            );


                            res.end(
                                JSON.stringify({
                                    error:
                                        "Question is required."
                                })
                            );


                            return;
                        }


                        // ----------------------------------------
                        // VALIDATE AGENTS
                        // ----------------------------------------

                        if (
                            !Array.isArray(agentSelections) ||
                            agentSelections.length === 0
                        ) {

                            res.writeHead(
                                400,
                                {
                                    ...CORS_HEADERS,
                                    "Content-Type":
                                        "application/json"
                                }
                            );


                            res.end(
                                JSON.stringify({
                                    error:
                                        "At least one agent is required."
                                })
                            );


                            return;
                        }


                        // ----------------------------------------
                        // EXTRACT AGENT IDS
                        // ----------------------------------------

                        const selectedAgentIds =
                            agentSelections
                                .map(
                                    (selection: unknown) => {

                                        if (
                                            typeof selection ===
                                            "string"
                                        ) {

                                            return selection;
                                        }


                                        if (
                                            typeof selection ===
                                            "object" &&
                                            selection !== null &&
                                            "id" in selection
                                        ) {

                                            const item =
                                                selection as {
                                                    id?: unknown
                                                };


                                            if (
                                                typeof item.id ===
                                                "string"
                                            ) {

                                                return item.id;
                                            }
                                        }


                                        return null;
                                    }
                                )
                                .filter(
                                    (
                                        id
                                    ): id is string =>
                                        id !== null
                                );


                        if (
                            selectedAgentIds.length !==
                            agentSelections.length
                        ) {

                            res.writeHead(
                                400,
                                {
                                    ...CORS_HEADERS,
                                    "Content-Type":
                                        "application/json"
                                }
                            );


                            res.end(
                                JSON.stringify({
                                    error:
                                        "One or more agent selections are invalid."
                                })
                            );


                            return;
                        }


                        // ----------------------------------------
                        // START / CONTINUE CONVERSATION
                        // ----------------------------------------

                        if (
                            requestedConversationId
                        ) {

                            currentConversationId =
                                requestedConversationId;

                        }


                        if (
                            !currentConversationId
                        ) {

                            const conversation =
                                await startConversation(
                                    question,
                                    selectedAgentIds
                                );


                            currentConversationId =
                                conversation.id;


                            console.log("");

                            console.log(
                                "New conversation:",
                                currentConversationId
                            );

                        }


                        const conversationId =
                            currentConversationId;


                        // ----------------------------------------
                        // SAVE USER MESSAGE
                        // ----------------------------------------

                        await appendUserMessage(
                            conversationId,
                            question
                        );


                        // ----------------------------------------
                        // STREAM AGENT RESPONSES
                        // ----------------------------------------

                        res.writeHead(
                            200,
                            {
                                ...CORS_HEADERS,

                                "Content-Type":
                                    "application/x-ndjson; charset=utf-8",

                                "Cache-Control":
                                    "no-cache, no-transform",

                                "Connection":
                                    "keep-alive",

                                "X-Accel-Buffering":
                                    "no"
                            }
                        );


                        res.flushHeaders();


                        // ----------------------------------------
                        // ANNOUNCE REQUEST START
                        // ----------------------------------------

                        res.write(
                            JSON.stringify({

                                type: "started",

                                conversationId

                            }) + "\n"
                        );


                        // ----------------------------------------
                        // SERIALIZE HISTORY WRITES
                        // ----------------------------------------

                        let historyWriteQueue:
                            Promise<void> =
                                Promise.resolve();


                        // ----------------------------------------
                        // DISPATCH INDEPENDENT AGENT INPUTS
                        // ----------------------------------------

                        await dispatchPrompt(
                            question,
                            agentSelections,

                            async (
                                agentId,
                                result
                            ) => {

                                let responseId:
                                    string | undefined;


                                // --------------------------------
                                // SAVE SUCCESSFUL RESPONSE
                                // --------------------------------

                                if (
                                    result.real === true &&
                                    !result.error &&
                                    typeof result.response === "string" &&
                                    result.response.length > 0
                                ) {

                                    const saveOperation =
                                        historyWriteQueue.then(
                                            async () => {

                                                return await appendAgentResponse(
                                                    conversationId,
                                                    agentId,
                                                    result.response
                                                );

                                            }
                                        );


                                    historyWriteQueue =
                                        saveOperation.then(
                                            () => undefined,
                                            () => undefined
                                        );


                                    try {

                                        responseId =
                                            await saveOperation;

                                    } catch (
                                        historyError
                                    ) {

                                        console.error(
                                            `Could not save ${agentId} response:`,
                                            historyError
                                        );

                                    }

                                }


                                // --------------------------------
                                // DELIVER INDIVIDUAL RESULT
                                // --------------------------------

                                if (
                                    !res.destroyed &&
                                    !res.writableEnded
                                ) {

                                    res.write(
                                        JSON.stringify({

                                            type: "agent",

                                            agent: agentId,

                                            response:
                                                result.response,

                                            responseId,

                                            elapsedMs:
                                                result.elapsedMs,

                                            real:
                                                result.real,

                                            model:
                                                result.model,

                                            error:
                                                result.error

                                        }) + "\n"
                                    );

                                }

                            }
                        );


                        // ----------------------------------------
                        // ALL AGENTS HAVE FINISHED
                        // ----------------------------------------

                        if (
                            !res.destroyed &&
                            !res.writableEnded
                        ) {

                            res.write(
                                JSON.stringify({

                                    type: "complete",

                                    conversationId

                                }) + "\n"
                            );


                            res.end();

                        }


                    } catch (error) {

                        console.error(
                            "Agent request error:",
                            error
                        );


                        // ----------------------------------------
                        // STREAMING RESPONSE ALREADY STARTED
                        // ----------------------------------------

                        if (res.headersSent) {

                            if (
                                !res.destroyed &&
                                !res.writableEnded
                            ) {

                                res.write(
                                    JSON.stringify({

                                        type: "error",

                                        error:
                                            "Agent request failed."

                                    }) + "\n"
                                );


                                res.end();

                            }

                        }


                        // ----------------------------------------
                        // NORMAL JSON ERROR RESPONSE
                        // ----------------------------------------

                        else {

                            res.writeHead(
                                500,
                                {
                                    ...CORS_HEADERS,

                                    "Content-Type":
                                        "application/json"
                                }
                            );


                            res.end(
                                JSON.stringify({
                                    error:
                                        "Agent request failed."
                                })
                            );

                        }

                    }

                }
            );


            return;
        }


        // ----------------------------------------------------
        // 404
        // ----------------------------------------------------

        res.writeHead(
            404,
            {
                ...CORS_HEADERS,
                "Content-Type":
                    "application/json"
            }
        );


        res.end(
            JSON.stringify({
                error:
                    "Not found."
            })
        );

    }
);


// ------------------------------------------------------------
// START SERVER
// ------------------------------------------------------------
server.listen(
    PORT,
    () => {

        console.log("");

        console.log(
            "AI Control Center backend"
        );

        console.log(
            "-------------------------"
        );

        console.log(
            `Agent API: http://localhost:${PORT}/api/agents`
        );

        console.log(
            `Conversation API: http://localhost:${PORT}/api/conversation`
        );

        console.log(
            `History API: http://localhost:${PORT}/api/conversations`
        );

        console.log("");

    }
);
