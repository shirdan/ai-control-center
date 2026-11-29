
(() => {
    "use strict";

    if (window.__geminiDispatchLoaded) return;
    window.__geminiDispatchLoaded = true;

    console.log("[GEMINI CONTENT] Content script loaded:", location.href);

    // =========================================================
    // CONFIGURATION / STATE
    // =========================================================

    const POLL_INTERVAL = 1000;
    const RESPONSE_TIMEOUT = 180000;
    const RESPONSE_STABLE_MS = 3000;

    let bridgePolling = false;
    let processingJob = false;
    let pollCount = 0;

    // Existing sign-in flags.
    let signInClicked = false;
    let googleAccountClicked = false;
    let tryAnotherWayClicked = false;
    let useYourPasskeyClicked = false;
    let continueClicked = false;
	
	let windowsHelloClicked = false;

    // =========================================================
    // BACKGROUND MESSAGE HELPER
    // =========================================================

    function sendToGeminiWorker(type, payload = {}) {
        return new Promise((resolve, reject) => {
            if (!chrome?.runtime?.sendMessage) {
                reject(new Error("Chrome runtime unavailable."));
                return;
            }

            const message = { type, ...payload };

            console.log("[GEMINI CONTENT] SEND MESSAGE:", message);

            chrome.runtime.sendMessage(message, response => {
                const runtimeError = chrome.runtime.lastError;

                if (runtimeError) {
                    reject(new Error(runtimeError.message));
                    return;
                }

                console.log(
                    "[GEMINI CONTENT] WORKER RESPONSE:",
                    type,
                    response
                );

                if (!response) {
                    reject(new Error("Background worker returned no response."));
                    return;
                }

                if (response.success === false) {
                    reject(new Error(response.error || "Worker request failed."));
                    return;
                }

                resolve(response.result ?? response);
            });
        });
    }

    // =========================================================
    // BRIDGE LOGGING
    // =========================================================

    async function bridgeLog(message, details = {}) {
        try {
            await sendToGeminiWorker("GEMINI_BRIDGE_LOG", {
                message,
                details
            });
        } catch (error) {
            console.warn("[GEMINI CONTENT] Bridge log failed:", error);
        }
    }

    // =========================================================
    // COMPLETE JOB
    // =========================================================

    async function completeJob(id, responseText, error = null) {
        console.log("[GEMINI CONTENT] COMPLETE JOB:", {
            id,
            responseLength: responseText?.length ?? 0,
            error
        });

        return sendToGeminiWorker("GEMINI_BRIDGE_COMPLETE", {
            id,
            response: responseText ?? "",
            error
        });
    }

    // =========================================================
    // SIGN-IN HELPERS
    // =========================================================

    function isVisible(element) {
        if (!(element instanceof HTMLElement)) return false;

        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();

        return (
            style.display !== "none" &&
            style.visibility !== "hidden" &&
            rect.width > 0 &&
            rect.height > 0
        );
    }

    function getText(element) {
        return (
            element.innerText ||
            element.textContent ||
            ""
        ).replace(/\s+/g, " ").trim();
    }

    function clickTarget(element, message) {
        if (!element) return false;

        console.log("[GEMINI SIGN-IN]", message, element);
        element.click();
        return true;
    }

    function launchGeminiPythonHelper() {
        console.log(
            "[GEMINI CONTENT] Requesting Windows automation from background."
        );

        chrome.runtime.sendMessage(
            { action: "GEMINI_WINDOWS_SELECTED" },
            response => {
                if (chrome.runtime.lastError) {
                    console.error(
                        "[GEMINI CONTENT] Native handoff error:",
                        chrome.runtime.lastError.message
                    );
                    return;
                }

                console.log(
                    "[GEMINI CONTENT] Native handoff response:",
                    response
                );
            }
        );
    }

    function testBackgroundWorkerConnection() {
        chrome.runtime.sendMessage(
            { action: "TEST_BACKGROUND_WORKER" },
            response => {
                if (chrome.runtime.lastError) {
                    console.error(
                        "[GEMINI CONTENT] Background test error:",
                        chrome.runtime.lastError.message
                    );
                    return;
                }

                console.log(
                    "[GEMINI CONTENT] Background test response:",
                    response
                );
            }
        );
    }

    function testNativeHostConnection() {
        chrome.runtime.sendMessage(
            { action: "TEST_NATIVE_HOST_CONNECTION" },
            response => {
                if (chrome.runtime.lastError) {
                    console.error(
                        "[GEMINI CONTENT] Native host test error:",
                        chrome.runtime.lastError.message
                    );
                    return;
                }

                console.log(
                    "[GEMINI CONTENT] Native host test response:",
                    response
                );
            }
        );
    }

    // =========================================================
    // SIGN-IN STEP 1: GEMINI SIGN IN
    // =========================================================

    function clickGeminiSignIn() {
        if (location.hostname !== "gemini.google.com") return false;
        if (signInClicked) return false;

        const candidates = [
            ...document.querySelectorAll(
                "button, [role='button'], a, [role='link']"
            )
        ];

        const target = candidates.find(element =>
            isVisible(element) &&
            /^sign in$/i.test(getText(element))
        );

        if (!target) return false;

        signInClicked = true;

        return clickTarget(target, "Clicking Gemini Sign in.");
    }

    // =========================================================
    // SIGN-IN STEP 2: GOOGLE ACCOUNT
    // =========================================================

    function clickGoogleAccount() {
        if (location.hostname !== "accounts.google.com") return false;
        if (googleAccountClicked) return false;

        if (!/choose an account/i.test(document.body?.innerText || "")) {
            return false;
        }

        for (const element of document.querySelectorAll("[data-identifier]")) {
            if (!isVisible(element)) continue;

            const email = element.getAttribute("data-identifier") || "";

            if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
                continue;
            }

            const target =
                element.closest('[role="link"], [role="button"], a, button') ||
                element;

            if (!isVisible(target)) continue;

            googleAccountClicked = true;

            return clickTarget(
                target,
                `Selecting Google account: ${email}`
            );
        }

        return false;
    }

    // =========================================================
    // SIGN-IN STEP 3: TRY ANOTHER WAY
    // =========================================================

    function clickGoogleTryAnotherWay() {
        if (location.hostname !== "accounts.google.com") return false;
        if (tryAnotherWayClicked) return false;

        const target = [
            ...document.querySelectorAll(
                "button, [role='button'], a, [role='link']"
            )
        ].find(element =>
            isVisible(element) &&
            /^try another way$/i.test(getText(element))
        );

        if (!target) return false;

        tryAnotherWayClicked = true;

        return clickTarget(target, "Clicking Google Try another way.");
    }

    // =========================================================
    // SIGN-IN STEP 4: USE YOUR PASSKEY
    // =========================================================

    function clickGoogleUseYourPasskey() {
        if (location.hostname !== "accounts.google.com") return false;
        if (useYourPasskeyClicked) return false;

        const target = [
            ...document.querySelectorAll(
                "button, [role='button'], a, [role='link']"
            )
        ].find(element =>
            isVisible(element) &&
            /^use your passkey$/i.test(getText(element))
        );

        if (!target) return false;

        useYourPasskeyClicked = true;

        return clickTarget(target, "Clicking Google Use your passkey.");
    }

    // =========================================================
    // SIGN-IN STEP 5: CONTINUE
    // =========================================================

    function clickGoogleContinue() {
        if (location.hostname !== "accounts.google.com") return false;
        if (continueClicked) return false;

        const target = [
            ...document.querySelectorAll(
                "button, [role='button'], a, [role='link']"
            )
        ].find(element =>
            isVisible(element) &&
            /^continue$/i.test(getText(element))
        );

        if (!target) return false;

        continueClicked = true;

        return clickTarget(target, "Clicking Google Continue.");
    }

    // =========================================================
    // SIGN-IN STEP 6: WINDOWS HELLO
    // =========================================================

	function clickWindowsHello() {
		if (location.hostname !== "accounts.google.com") return false;
		if (windowsHelloClicked) return false;

		windowsHelloClicked = true;

		// This is the native Windows handoff, not a webpage click.
		launchGeminiPythonHelper();
		return true;
	}

    // =========================================================
    // SIGN-IN PAGE OBSERVER
    // =========================================================

    function checkSignInPage() {
        if (location.hostname === "gemini.google.com") {
            clickGeminiSignIn();
            return;
        }

        if (location.hostname === "accounts.google.com") {
            if (clickGoogleAccount()) return;
            if (clickGoogleTryAnotherWay()) return;
            if (clickGoogleUseYourPasskey()) return;
            if (clickGoogleContinue()) return;
            clickWindowsHello();
        }
    }

    const signInObserver = new MutationObserver(checkSignInPage);

    if (document.documentElement) {
        signInObserver.observe(document.documentElement, {
            childList: true,
            subtree: true,
            attributes: true
        });
    }

    checkSignInPage();
    testBackgroundWorkerConnection();
	
	
	
	
	
	
	
	
	
	
	
	
	
	
	
	
	
	
    // =========================================================
    // AI CONTROL CENTER -> GEMINI BRIDGE DIAGNOSTICS
    // =========================================================

    const GEMINI_DIAGNOSTIC_BRIDGE = "http://127.0.0.1:3004";

    let geminiDiagnosticPollStarted = false;
    let geminiDiagnosticPollCount = 0;
    let geminiDiagnosticJobActive = false;

    function geminiDiagnosticLog(label, details = {}) {
        console.log(
            `[GEMINI CONTENT DIAGNOSTIC] ${new Date().toISOString()} | ${label}`,
            details
        );
    }

    async function geminiDiagnosticPostLog(message, details = {}) {
        try {
            const payload = {
                message,
                details: {
                    ...details,
                    source: "gemini-content-diagnostic",
                    url: location.href,
                    timestamp: new Date().toISOString()
                }
            };

            geminiDiagnosticLog("SENDING LOG TO NODE BRIDGE /log", payload);

            const response = await fetch(
                `${GEMINI_DIAGNOSTIC_BRIDGE}/log`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify(payload)
                }
            );

            const responseText = await response.text();

            geminiDiagnosticLog("BRIDGE /log RESPONSE", {
                status: response.status,
                ok: response.ok,
                responseText
            });

            return response.ok;
        } catch (error) {
            geminiDiagnosticLog("BRIDGE /log ERROR", {
                error: String(error)
            });

            return false;
        }
    }

    async function geminiDiagnosticCompleteJob(job, errorMessage) {
        if (!job?.id) {
            geminiDiagnosticLog("CANNOT COMPLETE JOB - NO JOB ID", job);
            return;
        }

        const payload = {
            id: job.id,
            error: errorMessage
        };

        geminiDiagnosticLog("SENDING DIAGNOSTIC POST /complete", payload);

        try {
            const response = await fetch(
                `${GEMINI_DIAGNOSTIC_BRIDGE}/complete`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify(payload)
                }
            );

            const responseText = await response.text();

            geminiDiagnosticLog("BRIDGE /complete RESPONSE", {
                id: job.id,
                status: response.status,
                ok: response.ok,
                responseText
            });

        } catch (error) {
            geminiDiagnosticLog("BRIDGE /complete FAILED", {
                id: job.id,
                error: String(error)
            });
        }
    }

    async function geminiDiagnosticPollOnce() {
        if (location.hostname !== "gemini.google.com") {
            geminiDiagnosticLog("POLL SKIPPED - NOT GEMINI", {
                hostname: location.hostname
            });
            return;
        }

        if (geminiDiagnosticJobActive) {
            geminiDiagnosticLog("POLL SKIPPED - JOB ALREADY ACTIVE");
            return;
        }

        geminiDiagnosticPollCount++;

        const pollNumber = geminiDiagnosticPollCount;
        const pollStarted = Date.now();

        geminiDiagnosticLog("POLL START", {
            pollNumber,
            endpoint: `${GEMINI_DIAGNOSTIC_BRIDGE}/next`
        });

        try {
            const response = await fetch(
                `${GEMINI_DIAGNOSTIC_BRIDGE}/next`,
                {
                    method: "GET",
                    cache: "no-store"
                }
            );

            const responseText = await response.text();

            geminiDiagnosticLog("POLL HTTP RESPONSE", {
                pollNumber,
                status: response.status,
                ok: response.ok,
                elapsedMs: Date.now() - pollStarted,
                responseText
            });

            if (!response.ok) {
                throw new Error(
                    `GET /next returned HTTP ${response.status}: ${responseText}`
                );
            }

            let data;

            try {
                data = JSON.parse(responseText);
            } catch (error) {
                throw new Error(
                    `Invalid JSON returned by /next: ${responseText}`
                );
            }

            if (!data?.job) {
                geminiDiagnosticLog("POLL SUCCESS - NO JOB AVAILABLE", {
                    pollNumber,
                    data
                });
                return;
            }

            // A real job was retrieved and removed from the pending queue.
            geminiDiagnosticJobActive = true;

            const job = data.job;

            geminiDiagnosticLog("JOB RECEIVED FROM AI CONTROL CENTER BRIDGE", {
                pollNumber,
                id: job.id,
                prompt: job.prompt,
                promptLength: job.prompt?.length,
                job
            });

            // Confirm that the content script received the queued prompt
            // and can send a diagnostic event back to the Node bridge.
            await geminiDiagnosticPostLog(
                "GEMINI CONTENT RECEIVED JOB",
                {
                    id: job.id,
                    prompt: job.prompt,
                    promptLength: job.prompt?.length,
                    pollNumber
                }
            );

            // This test deliberately does not submit the prompt to Gemini.
            // Complete it with a diagnostic error to avoid leaving the
            // request pending until the bridge timeout.
            await geminiDiagnosticCompleteJob(
                job,
                "Diagnostic-only poll: content.js successfully received the job. Gemini prompt submission is not enabled in this diagnostic."
            );

            geminiDiagnosticLog("DIAGNOSTIC JOB TEST FINISHED", {
                id: job.id
            });

        } catch (error) {
            geminiDiagnosticLog("POLL ERROR", {
                pollNumber,
                error: String(error),
                stack: error?.stack
            });

            await geminiDiagnosticPostLog(
                "GEMINI CONTENT POLL ERROR",
                {
                    pollNumber,
                    error: String(error)
                }
            );

        } finally {
            geminiDiagnosticJobActive = false;
        }
    }

    function startGeminiDiagnosticPolling() {
        if (geminiDiagnosticPollStarted) {
            geminiDiagnosticLog("POLLING ALREADY STARTED");
            return;
        }

        if (location.hostname !== "gemini.google.com") {
            geminiDiagnosticLog("POLLING NOT STARTED - WRONG HOST", {
                hostname: location.hostname
            });
            return;
        }

        geminiDiagnosticPollStarted = true;

        geminiDiagnosticLog("POLLING STARTED", {
            url: location.href,
            bridge: GEMINI_DIAGNOSTIC_BRIDGE,
            intervalMs: 2000
        });

        void geminiDiagnosticPostLog(
            "GEMINI CONTENT DIAGNOSTIC POLLING STARTED",
            {
                url: location.href
            }
        );

        // Poll immediately, then every 2 seconds.
        void geminiDiagnosticPollOnce();

        window.setInterval(() => {
            void geminiDiagnosticPollOnce();
        }, 2000);
    }

    // Start only on Gemini, and independently of the sign-in observer.
    startGeminiDiagnosticPolling();

    // Expose manual diagnostic controls in Gemini page DevTools.
    window.__GEMINI_DIAGNOSTIC__ = {
        poll: geminiDiagnosticPollOnce,

        status() {
            return {
                hostname: location.hostname,
                url: location.href,
                pollingStarted: geminiDiagnosticPollStarted,
                pollCount: geminiDiagnosticPollCount,
                jobActive: geminiDiagnosticJobActive,
                bridge: GEMINI_DIAGNOSTIC_BRIDGE
            };
        }
    };

	
	
	
	
	
	
	
	
	
	
	
	
	
	
	
	

    // =========================================================
    // GEMINI PAGE CHECK
    // =========================================================

    function isGeminiPage() {
        return location.hostname === "gemini.google.com";
    }

    // =========================================================
    // EDITOR DETECTION
    // =========================================================

    function getGeminiEditor() {
        const selectors = [
            "rich-textarea [contenteditable='true']",
            "rich-textarea textarea",
            "[contenteditable='true'][aria-label]",
            "div[role='textbox'][contenteditable='true']",
            "textarea"
        ];

        for (const selector of selectors) {
            for (const element of document.querySelectorAll(selector)) {
                if (!isVisible(element)) continue;

                const aria = (
                    element.getAttribute("aria-label") ||
                    element.getAttribute("placeholder") ||
                    ""
                ).toLowerCase();

                // Avoid accidentally selecting unrelated page text boxes.
                if (
                    selector === "textarea" &&
                    aria &&
                    !/prompt|message|gemini/i.test(aria)
                ) {
                    continue;
                }

                return element;
            }
        }

        return null;
    }

    // =========================================================
    // INSERT PROMPT
    // =========================================================

    function insertPrompt(editor, prompt) {
        editor.focus();

        if (editor instanceof HTMLTextAreaElement) {
            const setter = Object.getOwnPropertyDescriptor(
                HTMLTextAreaElement.prototype,
                "value"
            )?.set;

            setter?.call(editor, prompt);

            editor.dispatchEvent(new InputEvent("input", {
                bubbles: true,
                inputType: "insertText",
                data: prompt
            }));

            return;
        }

        // Use the editor's native insertion mechanism without
        // clearing its internal DOM.
        const inserted = document.execCommand(
            "insertText",
            false,
            prompt
        );

        editor.dispatchEvent(new InputEvent("input", {
            bubbles: true,
            inputType: "insertText",
            data: prompt
        }));

        if (
            !inserted &&
            !(editor.innerText || "").includes(prompt)
        ) {
            throw new Error("Prompt insertion into Gemini editor failed.");
        }
    }

    // =========================================================
    // SEND BUTTON DETECTION
    // =========================================================

    function getGeminiSendButton() {
        const selectors = [
            "button[aria-label*='Send' i]",
            "button[aria-label*='Submit' i]",
            "button[data-test-id*='send' i]",
            "button[mattooltip*='Send' i]"
        ];

        for (const selector of selectors) {
            for (const button of document.querySelectorAll(selector)) {
                if (!isVisible(button) || button.disabled) continue;
                return button;
            }
        }

        return null;
    }

    async function submitGeminiPrompt(prompt) {
        const editor = getGeminiEditor();

        if (!editor) {
            throw new Error("Gemini prompt editor was not found.");
        }

        console.log("[GEMINI CONTENT] EDITOR FOUND:", editor);

        insertPrompt(editor, prompt);

        // Wait briefly for the send button to enable.
        let sendButton = null;

        for (let attempt = 0; attempt < 30; attempt++) {
            sendButton = getGeminiSendButton();

            if (sendButton) break;

            await new Promise(resolve => setTimeout(resolve, 200));
        }

        if (!sendButton) {
            throw new Error("Gemini send button was not found or enabled.");
        }

        console.log("[GEMINI CONTENT] CLICKING SEND:", sendButton);
        sendButton.click();

        await bridgeLog("GEMINI PROMPT SUBMITTED", {
            promptLength: prompt.length
        });
    }

    // =========================================================
    // RESPONSE ELEMENTS
    // =========================================================

    function getAssistantMessages() {
        const selectors = [
            "model-response",
            ".model-response-text",
            "[data-test-id='model-response']",
            "[data-message-author='model']",
            "message-content"
        ];

        const found = new Set();

        for (const selector of selectors) {
            document.querySelectorAll(selector).forEach(element => {
                if (!isVisible(element)) return;

                const text = (element.innerText || "").trim();
                if (text) found.add(element);
            });
        }

        return [...found];
    }

    function getAssistantResponse(element) {
        const contentSelectors = [
            ".markdown",
            ".model-response-text",
            "message-content",
            ".response-container"
        ];

        for (const selector of contentSelectors) {
            const content = element.querySelector(selector);

            if (content) {
                const text = (content.innerText || content.textContent || "").trim();
                if (text) return text;
            }
        }

        return (element.innerText || element.textContent || "").trim();
    }

    function isGenerating() {
        const selectors = [
            "button[aria-label*='Stop' i]",
            "button[data-test-id*='stop' i]",
            "button[title*='Stop' i]"
        ];

        return selectors.some(selector =>
            [...document.querySelectorAll(selector)].some(isVisible)
        );
    }

    // =========================================================
    // WAIT FOR RESPONSE
    // =========================================================

    async function waitForResponse(previousCount, jobId) {
        const started = Date.now();

        let lastText = "";
        let lastChangedAt = 0;
        let responseStarted = false;

        console.log("[GEMINI CONTENT] WAITING FOR RESPONSE:", jobId);

        while (Date.now() - started < RESPONSE_TIMEOUT) {
            const messages = getAssistantMessages();

            if (messages.length > previousCount) {
                responseStarted = true;

                const latest = messages[messages.length - 1];
                const text = getAssistantResponse(latest);

                if (text && text !== lastText) {
                    lastText = text;
                    lastChangedAt = Date.now();

                    console.log("[GEMINI CONTENT] RESPONSE CHANGED:", {
                        id: jobId,
                        length: text.length,
                        preview: text.slice(0, 150)
                    });
                }

                if (
                    lastText &&
                    !isGenerating() &&
                    Date.now() - lastChangedAt >= RESPONSE_STABLE_MS
                ) {
                    return lastText;
                }
            }

            if (
                !responseStarted &&
                Date.now() - started > 60000
            ) {
                throw new Error(
                    "Gemini did not begin responding within 60 seconds."
                );
            }

            await new Promise(resolve => setTimeout(resolve, 500));
        }

        throw new Error("Timed out waiting for Gemini response.");
    }

    // =========================================================
    // PROCESS ONE JOB
    // =========================================================

    async function processGeminiJob(job) {
        if (
            !job ||
            typeof job.id !== "string" ||
            typeof job.prompt !== "string"
        ) {
            throw new Error("Invalid job received from Gemini bridge.");
        }

        console.group("[GEMINI CONTENT] JOB RECEIVED");
        console.log("ID:", job.id);
        console.log("Prompt:", job.prompt);
        console.groupEnd();

        await bridgeLog("PROMPT RECEIVED FROM NODE", {
            id: job.id,
            promptLength: job.prompt.length
        });

        const previousCount = getAssistantMessages().length;

        try {
            await submitGeminiPrompt(job.prompt);

            const responseText = await waitForResponse(
                previousCount,
                job.id
            );

            console.log("[GEMINI CONTENT] RESPONSE EXTRACTED:", {
                id: job.id,
                responseLength: responseText.length
            });

            await bridgeLog("GEMINI RESPONSE EXTRACTED", {
                id: job.id,
                responseLength: responseText.length
            });

            await completeJob(job.id, responseText);

            console.log("[GEMINI CONTENT] JOB COMPLETE:", job.id);

        } catch (error) {
            console.error("[GEMINI CONTENT] JOB FAILED:", job.id, error);

            await bridgeLog("GEMINI JOB FAILED", {
                id: job.id,
                error: error.message || String(error)
            });

            try {
                await completeJob(
                    job.id,
                    "",
                    error.message || String(error)
                );
            } catch (completionError) {
                console.error(
                    "[GEMINI CONTENT] FAILED TO REPORT ERROR:",
                    completionError
                );
            }
        }
    }

    // =========================================================
    // POLL BRIDGE
    // =========================================================

    async function pollGeminiBridge() {
        if (
            !isGeminiPage() ||
            bridgePolling ||
            processingJob
        ) {
            return;
        }

        bridgePolling = true;
        pollCount++;

        try {
            console.log("[GEMINI CONTENT] POLL:", pollCount);

            const data = await sendToGeminiWorker(
                "GEMINI_BRIDGE_NEXT"
            );

            console.log("[GEMINI CONTENT] /next RESULT:", data);

            if (!data?.job) {
                return;
            }

            processingJob = true;

            await processGeminiJob(data.job);

        } catch (error) {
            console.error("[GEMINI CONTENT] POLLING ERROR:", error);

        } finally {
            processingJob = false;
            bridgePolling = false;
        }
    }

    // =========================================================
    // START POLLING
    // =========================================================

    if (isGeminiPage()) {
        console.log("[GEMINI CONTENT] DISPATCHER STARTED.");

        void bridgeLog("Gemini dispatcher started", {
            url: location.href
        });

        void pollGeminiBridge();

        setInterval(
            pollGeminiBridge,
            POLL_INTERVAL
        );
    }

    // =========================================================
    // DEBUG API
    // =========================================================

    window.__GEMINI_BRIDGE_DEBUG__ = {
        poll: pollGeminiBridge,

        status() {
            return {
                url: location.href,
                pollCount,
                bridgePolling,
                processingJob,
                editorFound: !!getGeminiEditor(),
                sendButtonFound: !!getGeminiSendButton(),
                assistantMessageCount: getAssistantMessages().length
            };
        },

        testStatus() {
            return sendToGeminiWorker("GEMINI_BRIDGE_STATUS");
        },

        testNativeHost() {
            testNativeHostConnection();
        }
    };

    console.log("[GEMINI CONTENT] DEBUG API READY.");
})();
