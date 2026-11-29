"use strict";

// ============================================================
// COPILOT EXTENSION BACKGROUND SERVICE WORKER
// ============================================================

const COPILOT_BRIDGE_URL = "http://copilot-bridge.local:3003";

// ============================================================
// BRIDGE REQUEST HELPER
// ============================================================

async function bridgeFetch(path, options = {}) {
    const url = `${COPILOT_BRIDGE_URL}${path}`;

    console.log("[COPILOT WORKER] Fetch:", url);

    const response = await fetch(url, {
        cache: "no-store",
        ...options
    });

    const responseText = await response.text();

    console.log("[COPILOT WORKER] HTTP:", response.status, path);

    if (!response.ok) {
        throw new Error(
            `Bridge ${path} returned HTTP ${response.status}: ${responseText}`
        );
    }

    if (!responseText) {
        return null;
    }

    try {
        return JSON.parse(responseText);
    } catch {
        return responseText;
    }
}

// ============================================================
// GET NEXT JOB
// ============================================================

async function getNextJob() {
    return bridgeFetch("/next", {
        method: "GET",
        headers: {
            "Accept": "application/json"
        }
    });
}

// ============================================================
// BRIDGE LOG
// ============================================================

async function sendBridgeLog(message, details = null) {
    const payload = {
        message,
        details,
        requestId: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        source: "copilot-background-worker"
    };

    return bridgeFetch("/log", {
        method: "POST",
        headers: {
            "Content-Type": "text/plain"
        },
        body: JSON.stringify(payload)
    });
}

// ============================================================
// COMPLETE JOB
// ============================================================

async function completeJob(id, responseText, error = null) {
    const payload = error
        ? { id, error: String(error) }
        : { id, response: responseText };

    return bridgeFetch("/complete", {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        body: JSON.stringify(payload)
    });
}

// ============================================================
// TEST BRIDGE CONNECTION
// ============================================================

async function getBridgeStatus() {
    return bridgeFetch("/status", {
        method: "GET",
        headers: {
            "Accept": "application/json"
        }
    });
}

// ============================================================
// EXTENSION MESSAGE HANDLER
// ============================================================

chrome.runtime.onMessage.addListener(
    (message, sender, sendResponse) => {

        if (!message || !message.type) {
            return;
        }

        console.log(
            "[COPILOT WORKER] Message received:",
            message.type
        );

        (async () => {

            try {

                let result;

                switch (message.type) {

                    case "COPILOT_BRIDGE_STATUS":
                        result = await getBridgeStatus();
                        break;

                    case "COPILOT_BRIDGE_NEXT":
                        result = await getNextJob();
                        break;

                    case "COPILOT_BRIDGE_LOG":
                        result = await sendBridgeLog(
                            message.message,
                            message.details ?? null
                        );
                        break;

                    case "COPILOT_BRIDGE_COMPLETE":
                        result = await completeJob(
                            message.id,
                            message.response ?? "",
                            message.error ?? null
                        );
                        break;

                    default:
                        sendResponse({
                            success: false,
                            error: `Unknown message type: ${message.type}`
                        });
                        return;
                }

                sendResponse({
                    success: true,
                    result
                });

            } catch (error) {

                console.error(
                    "[COPILOT WORKER] Request failed:",
                    error
                );

                sendResponse({
                    success: false,
                    error: error.message || String(error)
                });

            }

        })();

        // Keep the message channel open for async response.
        return true;
    }
);

// ============================================================
// WORKER STARTUP
// ============================================================

console.log("[COPILOT WORKER] Background service worker loaded");
console.log("[COPILOT WORKER] Bridge:", COPILOT_BRIDGE_URL);
