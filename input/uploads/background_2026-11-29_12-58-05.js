
 // =========================================================
 // GEMINI BACKGROUND SERVICE WORKER
 // =========================================================

const NATIVE_HOST = "com.ai_control_center.gemini_helper";

console.log("[GEMINI BACKGROUND] Service worker loaded.");
console.log("[GEMINI BACKGROUND] Native host:", NATIVE_HOST);


// =========================================================
// RECEIVE REQUEST FROM CONTENT.JS
// =========================================================
chrome.runtime.onMessage.addListener(
    (message, sender, sendResponse) => {

        const timestamp = new Date().toISOString();

        const senderInfo = {
            timestamp,
            tabId: sender.tab?.id ?? null,
            windowId: sender.tab?.windowId ?? null,
            url: sender.tab?.url ?? null,
            frameId: sender.frameId ?? null,
            origin: sender.origin ?? null
        };

        console.group(
            "[GEMINI BACKGROUND] INCOMING MESSAGE"
        );

        console.log("Timestamp:", timestamp);
        console.log("Sender:", senderInfo);
        console.log("Message:", message);
        console.log("Action:", message?.action);

        console.groupEnd();

        // Centralized response logger.
        function respond(data) {

            console.group(
                "[GEMINI BACKGROUND] OUTGOING RESPONSE"
            );

            console.log("Timestamp:", new Date().toISOString());
            console.log("Original action:", message?.action);
            console.log("Response:", data);

            console.groupEnd();

            sendResponse(data);
        }

        // -------------------------------------------------
        // TEST CONTENT.JS -> BACKGROUND.JS
        // -------------------------------------------------

        if (message?.action === "TEST_BACKGROUND_WORKER") {

            console.log(
                "[GEMINI BACKGROUND] TEST REQUEST RECEIVED."
            );

            const result = testBackgroundWorker();

            respond(result);

            return false;
        }

        // -------------------------------------------------
        // TEST CONTENT.JS -> NATIVE HOST
        // -------------------------------------------------

        if (message?.action === "TEST_NATIVE_HOST_CONNECTION") {

            console.log(
                "[GEMINI BACKGROUND] NATIVE HOST TEST REQUEST RECEIVED."
            );

            startGeminiWindowsAutomation(respond);

            return true;
        }

        // -------------------------------------------------
        // WINDOWS HELLO
        // -------------------------------------------------

        if (message?.action === "GEMINI_WINDOWS_SELECTED") {

            console.log(
                "[GEMINI BACKGROUND] WINDOWS HELLO REQUEST RECEIVED."
            );

            focusGeminiThenLaunchNativeHost(
                sender,
                respond
            );

            return true;
        }

        // -------------------------------------------------
        // UNKNOWN MESSAGE
        // -------------------------------------------------

        console.warn(
            "[GEMINI BACKGROUND] UNHANDLED MESSAGE:",
            message
        );

        return false;
    }
);


// =========================================================
// BACKGROUND WORKER TEST
// =========================================================

function testBackgroundWorker() {

    console.log(
        "[GEMINI BACKGROUND TEST] This is a background worker!"
    );

    console.log(
        "[GEMINI BACKGROUND TEST] JavaScript execution confirmed."
    );

    return {
        success: true,
        message: "Background worker is running."
    };
}



 // =========================================================
 // FOCUS GEMINI TAB AND WINDOW BEFORE NATIVE HOST
 // =========================================================
async function focusGeminiThenLaunchNativeHost(
    sender,
    sendResponse
) {

    try {

        const tab = sender.tab;

        if (
            !tab ||
            typeof tab.id !== "number" ||
            typeof tab.windowId !== "number"
        ) {

            console.error(
                "[GEMINI BACKGROUND] Sender tab information unavailable."
            );

            sendResponse({
                success: false,
                error: "Gemini sender tab information unavailable."
            });

            return;
        }

        console.log(
            "[GEMINI BACKGROUND] Activating Gemini tab:",
            tab.id
        );

        // ---------------------------------------------
        // STEP 1: ACTIVATE GEMINI TAB
        // ---------------------------------------------

        await chrome.tabs.update(tab.id, {
            active: true
        });

        console.log(
            "[GEMINI BACKGROUND] Gemini tab activated."
        );


        // ---------------------------------------------
        // STEP 2: FOCUS GEMINI CHROME WINDOW
        // ---------------------------------------------

        console.log(
            "[GEMINI BACKGROUND] Focusing Gemini Chrome window:",
            tab.windowId
        );

        await chrome.windows.update(tab.windowId, {
            focused: true
        });

        console.log(
            "[GEMINI BACKGROUND] Gemini Chrome window focused."
        );


        // ---------------------------------------------
        // STEP 3: LAUNCH NATIVE HOST
        // ---------------------------------------------

        console.log(
            "[GEMINI BACKGROUND] Focus sequence completed. Launching Native Host."
        );

        startGeminiWindowsAutomation(sendResponse);

    } catch (error) {

        console.error(
            "[GEMINI BACKGROUND] Gemini focus failed:",
            error
        );

        sendResponse({
            success: false,
            error: "Failed to focus Gemini before Native Host launch: " +
                error.message
        });
    }
}


// =========================================================
// START GEMINI WINDOWS AUTOMATION
// =========================================================

function startGeminiWindowsAutomation(sendResponse) {

    console.log(
        "[GEMINI BACKGROUND] Starting Windows automation..."
    );

    let port;
    let responseSent = false;

    function respond(data) {

        if (responseSent) return;

        responseSent = true;

        console.log(
            "[GEMINI BACKGROUND] Sending response:",
            JSON.stringify(data, null, 2)
        );

        if (sendResponse) {
            sendResponse(data);
        }
    }

    try {

        console.log(
            "[GEMINI BACKGROUND] Connecting to native host:",
            NATIVE_HOST
        );

        port = chrome.runtime.connectNative(NATIVE_HOST);

        console.log(
            "[GEMINI BACKGROUND] Native host connected."
        );


        // ---------------------------------------------
        // RECEIVE NATIVE HOST RESPONSE
        // ---------------------------------------------

        port.onMessage.addListener(message => {

            console.log(
                "[GEMINI BACKGROUND] Native host response:",
                JSON.stringify(message, null, 2)
            );

            respond({
                success: message.success === true,
                response: message
            });

        });


        // ---------------------------------------------
        // NATIVE HOST DISCONNECTED
        // ---------------------------------------------

        port.onDisconnect.addListener(() => {

            const error = chrome.runtime.lastError;

            if (error) {

                console.error(
                    "[GEMINI BACKGROUND] Native host error:",
                    error.message
                );

                respond({
                    success: false,
                    error: error.message
                });

            } else {

                console.log(
                    "[GEMINI BACKGROUND] Native host disconnected normally."
                );
            }
        });


        // ---------------------------------------------
        // SEND PYTHON LAUNCH REQUEST
        // ---------------------------------------------

        const request = {
            action: "RUN_GEMINI_PYTHON_HELPER",
            source: "gemini-content-script",
            event: "WINDOWS_HELLO_SELECTED"
        };

        console.log(
            "[GEMINI BACKGROUND] Sending launch request:",
            JSON.stringify(request, null, 2)
        );

        port.postMessage(request);

        console.log(
            "[GEMINI BACKGROUND] Launch request posted successfully."
        );

    } catch (error) {

        console.error(
            "[GEMINI BACKGROUND] Automation launch failed:",
            error
        );

        respond({
            success: false,
            error: error.message
        });
    }
}
