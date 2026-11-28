import http from "http";
import { randomUUID } from "crypto";
import { appendFile } from "fs/promises";
import path from "path";

// ============================================================
// CONFIGURATION
// ============================================================

const HOST = "127.0.0.1";
const PORT = 3003;

const REQUEST_TIMEOUT = 180000;
const MAX_BODY_SIZE = 2 * 1024 * 1024;

const LOG_FILE = path.join(
    process.cwd(),
    "copilot-bridge.log"
);

// ============================================================
// TYPES
// ============================================================

interface BridgeRequest {
    id: string;
    prompt: string;
    resolve: (response: string) => void;
    reject: (error: Error) => void;
    timer: NodeJS.Timeout;
}

interface PendingRequest {
    id: string;
    prompt: string;
}

interface RequestBody {
    id?: string;
    prompt?: string;
    response?: string;
    error?: string;
    message?: string;
    details?: unknown;
}

// ============================================================
// STATE
// ============================================================

const pending: BridgeRequest[] = [];
const active = new Map<string, BridgeRequest>();

let server: http.Server | null = null;

// ============================================================
// HTTP RESPONSE / CORS
// ============================================================
function setCorsHeaders(
    req: http.IncomingMessage,
    res: http.ServerResponse
) {
	const allowedOrigins = [
		"https://copilot.com",
		"https://www.copilot.com",
		"https://copilot.microsoft.com",
		"https://claude.ai",
		"http://localhost:5173",
		"http://127.0.0.1:5173",
		"chrome-extension://oiaohmkhmlhbolbopdhkifecdceieeke",
		"http://127.0.0.1:3001",
		"http://127.0.0.1:3002",
		"http://127.0.0.1:3003"
	];

    const origin = req.headers.origin || "";

    const allowOrigin = allowedOrigins.includes(origin) ? origin : "null";

    res.setHeader("Access-Control-Allow-Origin", allowOrigin);
}

function sendText(
  req: http.IncomingMessage,
  res: http.ServerResponse,
  status: number,
  data: unknown
) {
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });

  res.end(
    typeof data === "string" ? data : JSON.stringify(data)
  );
}

// ============================================================
// FILE LOGGING
// ============================================================
async function writeLog(
    message: string,
    details: Record<string, unknown> = {}
) {
    // File logging disabled.
}

// ============================================================
// READ REQUEST BODY
// ============================================================
function readBody(
    req: http.IncomingMessage
): Promise<RequestBody> {

    return new Promise((resolve, reject) => {

        let body = "";
        let rejected = false;

        req.on("data", chunk => {

            if (rejected) return;

            body += chunk.toString();

            if (Buffer.byteLength(body, "utf8") > MAX_BODY_SIZE) {

                rejected = true;

                reject(
                    new Error("Request body too large")
                );

                req.resume();
            }
        });

        req.on("end", () => {

            if (rejected) return;

            try {

                resolve(JSON.parse(body));

            } catch {

                reject(
                    new Error("Invalid JSON")
                );
            }
        });

        req.on("error", error => {

            if (!rejected) {
                reject(error);
            }
        });
    });
}

// ============================================================
// GET NEXT PROMPT
// ============================================================

function getNextPrompt(): PendingRequest | null {

    const request = pending.shift();

    if (!request) {
        return null;
    }

    active.set(request.id, request);

    return {
        id: request.id,
        prompt: request.prompt
    };
}

// ============================================================
// COMPLETE REQUEST
// ============================================================

function completeRequest(
    id: string,
    response: string,
    error?: string
): boolean {

    const request = active.get(id);

    if (!request) {
        return false;
    }

    active.delete(id);

    clearTimeout(request.timer);

    if (error) {

        request.reject(
            new Error(error)
        );

    } else {

        request.resolve(response);
    }

    console.log(
        `[COPILOT BRIDGE] Completed: ${id}`
    );

    return true;
}

// ============================================================
// HTTP ROUTER
// ============================================================

async function handleRequest(
    req: http.IncomingMessage,
    res: http.ServerResponse
) {

    // --------------------------------------------------------
    // OPTIONS - CORS PREFLIGHT
    // --------------------------------------------------------

    if (req.method === "OPTIONS") {

        sendText(req, res, 204, "");

        return;
    }

    // --------------------------------------------------------
    // GET /next - EXTENSION REQUESTS NEXT PROMPT
    // --------------------------------------------------------

    if (
        req.method === "GET" &&
        req.url === "/next"
    ) {

        const job = getNextPrompt();

        if (job) {

            console.log(
                `[COPILOT BRIDGE] Sent prompt to extension: ${job.id}`
            );

            await writeLog(
                "Prompt delivered to extension",
                job
            );
        }

        sendText(req, res, 200, { job });

        return;
    }

    // --------------------------------------------------------
    // POST /complete - EXTENSION RETURNS RESPONSE
    // --------------------------------------------------------

    if (
        req.method === "POST" &&
        req.url === "/complete"
    ) {

        try {

            const data = await readBody(req);

            if (
                typeof data.id !== "string" ||
                (
                    typeof data.response !== "string" &&
                    typeof data.error !== "string"
                )
            ) {

                sendText(req, res, 400, {
                    error: "Invalid request"
                });

                return;
            }

            const success = completeRequest(
                data.id,
                data.response || "",
                data.error
            );

            await writeLog(
                success
                    ? "Extension completed request"
                    : "Unknown or expired request",
                {
                    id: data.id,
                    success,
                    error: data.error
                }
            );

            sendText(req, res, success ? 200 : 404, {
                success
            });

        } catch (error) {

            sendText(req, res, 400, {
                error: String(error)
            });
        }

        return;
    }

    // --------------------------------------------------------
    // POST /log - EXTENSION DIAGNOSTIC LOGGING
    // --------------------------------------------------------

    if (
        req.method === "POST" &&
        req.url === "/log"
    ) {

        try {

            const data = await readBody(req);

            await writeLog(
                data.message || "Unknown extension event",
                data.details
            );

            sendText(req, res, 200, {
                success: true
            });

        } catch (error) {

            console.error(
                "[COPILOT BRIDGE] Log write error:",
                error
            );

            sendText(req, res, 500, {
                error: String(error)
            });
        }

        return;
    }

    // --------------------------------------------------------
    // GET /status - BRIDGE STATUS
    // --------------------------------------------------------

    if (
        req.method === "GET" &&
        req.url === "/status"
    ) {

        sendText(req, res, 200, {
            running: true,
            pending: pending.length,
            active: active.size
        });

        return;
    }

    // --------------------------------------------------------
    // UNKNOWN ROUTE
    // --------------------------------------------------------

    sendText(req, res, 404, {
        error: "Not found"
    });
}

// ============================================================
// START SERVER
// ============================================================

export function startBridge(): Promise<void> {

    if (server?.listening) {
        return Promise.resolve();
    }

    return new Promise((resolve, reject) => {

        server = http.createServer((req, res) => {

            handleRequest(req, res).catch(error => {

                console.error(
                    "[COPILOT BRIDGE]",
                    error
                );

                if (!res.headersSent) {

                    sendText(req, res, 500, {
                        error: "Internal bridge error"
                    });
                }
            });
        });

        server.once("error", reject);

        server.listen(PORT, HOST, () => {

            console.log(
                `[COPILOT BRIDGE] Listening on ${HOST}:${PORT}`
            );

            resolve();
        });
    });
}

// ============================================================
// SEND PROMPT FROM COPILOT.TS
// ============================================================

export async function sendPrompt(
    prompt: string
): Promise<string> {

    if (!server?.listening) {
        await startBridge();
    }

    return new Promise((resolve, reject) => {

        const id = randomUUID();

        const request: BridgeRequest = {
            id,
            prompt,
            resolve,
            reject,

            timer: setTimeout(() => {

                const index = pending.findIndex(
                    item => item.id === id
                );

                if (index !== -1) {
                    pending.splice(index, 1);
                }

                active.delete(id);

                reject(
                    new Error("Copilot response timed out.")
                );

            }, REQUEST_TIMEOUT)
        };

        pending.push(request);

        console.log(
            `[COPILOT BRIDGE] Queued: ${id}`
        );
    });
}

// ============================================================
// STOP SERVER
// ============================================================

export function stopBridge(): Promise<void> {

    if (!server?.listening) {
        return Promise.resolve();
    }

    for (const request of [
        ...pending,
        ...active.values()
    ]) {

        clearTimeout(request.timer);

        request.reject(
            new Error("Copilot bridge stopped.")
        );
    }

    pending.length = 0;
    active.clear();

    return new Promise((resolve, reject) => {

        server!.close(error => {

            server = null;

            if (error) {

                reject(error);

            } else {

                console.log(
                    "[COPILOT BRIDGE] Stopped"
                );

                resolve();
            }
        });
    });
}