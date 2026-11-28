(() => {

    if (window.__claudeGoogleSignInHelperLoaded) return;
    window.__claudeGoogleSignInHelperLoaded = true;

    let actionTaken = false;
    let googleRecoveryAttempts = 0;
    let googleRecoveryTimer = null;
    let nextGoogleRecoveryTime = 0;

    const MAX_GOOGLE_RECOVERY_ATTEMPTS = 3;
    const GOOGLE_RECOVERY_DELAY = 1200;
    const GOOGLE_RECOVERY_INTERVAL = 3000;

    // =========================================================
    // COMMON HELPERS
    // =========================================================

    const isVisible = (element) => {

        if (!(element instanceof HTMLElement)) return false;

        const style = window.getComputedStyle(element);
        const rect = element.getBoundingClientRect();

        return style.display !== "none" &&
            style.visibility !== "hidden" &&
            rect.width > 0 &&
            rect.height > 0;

    };

    const normalizedText = (element) =>
        (element.innerText || element.textContent || "")
            .replace(/\s+/g, " ")
            .trim();

    // =========================================================
    // ALERT EXTENSION BRIDGE
    // =========================================================

    function notifyAlertExtension() {

        if (location.hostname !== "claude.ai") return;

        let acknowledged = false;
        let attempts = 0;

        function sendNotification() {

            if (acknowledged || attempts >= 20) {
                clearInterval(notificationTimer);
                return;
            }

            attempts++;

            document.dispatchEvent(
                new Event("CLAUDE_ALERT_EXTENSION_START")
            );

        }

        function receiveAcknowledgement() {

            acknowledged = true;

            console.log(
                "[Claude sign-in] Alert extension acknowledged."
            );

            clearInterval(notificationTimer);

            document.removeEventListener(
                "CLAUDE_ALERT_EXTENSION_ACK",
                receiveAcknowledgement
            );

        }

        document.addEventListener(
            "CLAUDE_ALERT_EXTENSION_ACK",
            receiveAcknowledgement
        );

        const notificationTimer = setInterval(
            sendNotification,
            500
        );

        sendNotification();

    }

    // =========================================================
    // GOOGLE SIGN-IN RECOVERY
    // =========================================================

    function recoverGoogleSignIn() {

        if (location.hostname !== "claude.ai") return false;

        const bodyText = document.body?.innerText || "";

        if (!/google\s+didn['’]?t\s+open/i.test(bodyText)) {
            return false;
        }

        if (googleRecoveryAttempts >= MAX_GOOGLE_RECOVERY_ATTEMPTS) {
            return true;
        }

        if (googleRecoveryTimer !== null) return true;

        const now = Date.now();

        if (now < nextGoogleRecoveryTime) return true;

        googleRecoveryTimer = setTimeout(() => {

            googleRecoveryTimer = null;

            const currentText = document.body?.innerText || "";

            if (!/google\s+didn['’]?t\s+open/i.test(currentText)) {
                return;
            }

            if (googleRecoveryAttempts >= MAX_GOOGLE_RECOVERY_ATTEMPTS) {
                return;
            }

            const candidates = [
                ...document.querySelectorAll(
                    'button, [role="button"], a, [role="link"]'
                )
            ];

            const target = candidates.find(element =>
                isVisible(element) &&
                /^continue with google$/i.test(normalizedText(element))
            );

            if (!target) {

                console.log(
                    "[Claude recovery] Continue with Google button not found."
                );

                return;
            }

            googleRecoveryAttempts++;

            nextGoogleRecoveryTime =
                Date.now() + GOOGLE_RECOVERY_INTERVAL;

            console.log(
                `[Claude recovery] Retry ${googleRecoveryAttempts}/${MAX_GOOGLE_RECOVERY_ATTEMPTS}: clicking Continue with Google.`
            );

            target.click();

            if (googleRecoveryAttempts < MAX_GOOGLE_RECOVERY_ATTEMPTS) {

                googleRecoveryTimer = setTimeout(() => {

                    googleRecoveryTimer = null;
                    checkPage();

                }, GOOGLE_RECOVERY_INTERVAL);

            }

        }, GOOGLE_RECOVERY_DELAY);

        return true;

    }

    // =========================================================
    // CLAUDE GOOGLE BUTTON
    // =========================================================

    function clickClaudeGoogleButton() {

        const candidates = [
            ...document.querySelectorAll(
                'button, [role="button"], a, [role="link"]'
            )
        ];

        const target = candidates.find(element =>
            isVisible(element) &&
            /continue with google/i.test(normalizedText(element))
        );

        if (target) {

            actionTaken = true;

            console.log(
                "[Claude sign-in] Clicking Continue with Google."
            );

            target.click();

            return true;

        }

        return false;

    }

    // =========================================================
    // GOOGLE ACCOUNT SELECTION
    // =========================================================

    function clickGoogleAccountForClaude() {

        const bodyText = document.body?.innerText || "";

        if (
            !/choose an account/i.test(bodyText) ||
            !/to continue to claude/i.test(bodyText)
        ) {
            return false;
        }

        const candidates = [
            ...document.querySelectorAll(
                '[data-identifier], [role="link"], ' +
                '[role="button"], a, button'
            )
        ];

        const account = candidates.find(element => {

            if (!isVisible(element)) return false;

            const identifier =
                element.getAttribute("data-identifier") || "";

            const text = normalizedText(element);

            return /.+@.+\..+/.test(identifier + " " + text) &&
                !/use another account/i.test(text);

        });

        if (account) {

            actionTaken = true;

            console.log(
                "[Claude sign-in] Selecting the displayed Google account."
            );

            account.click();

            return true;

        }

        return false;

    }

    // =========================================================
    // GOOGLE CONTINUE
    // =========================================================

    function clickGoogleContinueForClaude() {

        const bodyText = document.body?.innerText || "";

        if (!/signing back in to claude/i.test(bodyText)) {
            return false;
        }

        const candidates = [
            ...document.querySelectorAll(
                'button, [role="button"], input[type="submit"]'
            )
        ];

        const target = candidates.find(element => {

            if (!isVisible(element)) return false;

            const text = normalizedText(element) ||
                element.getAttribute("value") || "";

            return /^continue$/i.test(text);

        });

        if (target) {

            actionTaken = true;

            console.log(
                "[Claude sign-in] Clicking Google Continue."
            );

            target.click();

            return true;

        }

        return false;

    }
	
	// =========================================================
	// GOOGLE — CONTINUE AS SID
	// =========================================================

	function clickGoogleContinueAsSid() {

		if (location.hostname !== "accounts.google.com") {
			return false;
		}

		const candidates = [
			...document.querySelectorAll(
				'button, [role="button"], a, [role="link"]'
			)
		];

		const target = candidates.find(element => {

			if (!isVisible(element)) return false;

			const text = normalizedText(element);

			return /^continue as\s+sid$/i.test(text);

		});

		if (target) {

			console.log(
				"[Claude sign-in] Clicking Continue as Sid."
			);

			target.click();

			return true;

		}

		return false;

	}

    // =========================================================
    // PAGE CHECK
    // =========================================================

    function checkPage() {

        if (location.hostname === "claude.ai") {

            if (recoverGoogleSignIn()) {
                return;
            }

            if (!actionTaken) {
                clickClaudeGoogleButton();
            }

		} else if (location.hostname === "accounts.google.com") {

			if (clickGoogleContinueAsSid()) {
				observer.disconnect();
				return;
			}

			if (actionTaken) return;

			if (clickGoogleContinueForClaude()) {
				observer.disconnect();
				return;
			}

			if (clickGoogleAccountForClaude()) {
				observer.disconnect();
				return;
			}

		}

    }

    // =========================================================
    // PAGE OBSERVER
    // =========================================================

    const observer = new MutationObserver(checkPage);

    if (document.documentElement) {

        observer.observe(document.documentElement, {
            childList: true,
            subtree: true,
            attributes: true
        });

    }

    notifyAlertExtension();

    checkPage();

    window.setTimeout(() => {
        observer.disconnect();
    }, 120000);

    // =========================================================
    // CLAUDE NODE BRIDGE
    // =========================================================

    const CLAUDE_BRIDGE_URL = "http://127.0.0.1:3002";

    let bridgePolling = false;
    let bridgePollCount = 0;
    let processingJob = false;

    // =========================================================
    // BRIDGE LOGGING
    // =========================================================

    async function bridgeLog(message, details = null) {

        try {

            const response = await fetch(
                `${CLAUDE_BRIDGE_URL}/log`,
                {
                    method: "POST",
                    headers: {
                        "Content-Type": "text/plain"
                    },
                    body: JSON.stringify({
                        message,
                        details
                    })
                }
            );

            if (!response.ok) {

                console.error(
                    "[CLAUDE BRIDGE] Log HTTP error:",
                    response.status
                );

            }

        } catch (error) {

            console.error(
                "[CLAUDE BRIDGE] Log connection failed:",
                error.message
            );

        }

    }

    // =========================================================
    // POST RESPONSE BACK TO NODE
    // =========================================================

    async function completeClaudeJob(id, responseText, error = null) {

        const payload = error
            ? { id, error: String(error) }
            : { id, response: responseText };

        const response = await fetch(
            `${CLAUDE_BRIDGE_URL}/complete`,
            {
                method: "POST",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(payload)
            }
        );

        if (!response.ok) {

            throw new Error(
                `Node /complete returned HTTP ${response.status}`
            );

        }

        await bridgeLog(
            error
                ? "JOB ERROR SENT TO NODE"
                : "CLAUDE RESPONSE SENT TO NODE",
            {
                id,
                responseLength: responseText?.length || 0,
                error: error ? String(error) : null
            }
        );

    }

    // =========================================================
    // CLAUDE EDITOR
    // =========================================================

    function getClaudeEditor() {

        return document.querySelector(
            'div[role="textbox"][aria-label="Write your prompt to Claude"]'
        );

    }

    // =========================================================
    // INSERT PROMPT INTO CLAUDE
    // =========================================================
	async function insertClaudePrompt(prompt) {
		const editor = document.querySelector(
			'div[role="textbox"][aria-label="Write your prompt to Claude"]'
		);

		if (!editor) {
			throw new Error("Claude prompt editor not found.");
		}

		editor.focus();

		const inserted = document.execCommand(
			"insertText",
			false,
			prompt
		);

		if (!inserted || !editor.innerText.includes(prompt)) {
			throw new Error("Failed to insert prompt into Claude editor.");
		}

		// Notify Claude that the editor content has changed.
		editor.dispatchEvent(new InputEvent("input", {
			bubbles: true,
			inputType: "insertText",
			data: prompt
		}));

		editor.dispatchEvent(new Event("change", {
			bubbles: true
		}));

		bridgeLog("PROMPT INSERTED INTO CLAUDE EDITOR", {
			promptLength: prompt.length,
			prompt: prompt
		});

		// Wait for Claude to enable its Send button.
		const timeout = 10000;
		const interval = 100;
		const started = Date.now();

		let sendButton = null;

		while (Date.now() - started < timeout) {
			sendButton = document.querySelector(
				'button[data-testid="chat-input-send"]'
			);

			if (
				sendButton &&
				!sendButton.disabled &&
				sendButton.getAttribute("aria-disabled") !== "true"
			) {
				break;
			}

			await new Promise(resolve => setTimeout(resolve, interval));
		}

		if (
			!sendButton ||
			sendButton.disabled ||
			sendButton.getAttribute("aria-disabled") === "true"
		) {
			const buttons = Array.from(document.querySelectorAll("button"))
				.map(button => ({
					text: button.innerText,
					ariaLabel: button.getAttribute("aria-label"),
					testId: button.getAttribute("data-testid"),
					disabled: button.disabled,
					ariaDisabled: button.getAttribute("aria-disabled")
				}))
				.filter(button =>
					button.testId?.includes("send") ||
					button.ariaLabel?.toLowerCase().includes("send")
				);

			bridgeLog("CLAUDE SEND BUTTON NOT READY", {
				buttons: buttons
			});

			throw new Error(
				"Claude Send button did not become enabled within 10 seconds."
			);
		}

		sendButton.click();

		bridgeLog("CLAUDE SEND BUTTON CLICKED", {
			promptLength: prompt.length
		});
	}


    // =========================================================
    // RESPONSE HELPERS
    // =========================================================

    function getAssistantMessages() {

        return [
            ...document.querySelectorAll(
                'div[data-testid="assistant-message"]'
            )
        ];

    }

    function getAssistantResponse(message) {

        if (!message) return "";

        const responseElement = message.querySelector(
            "[data-perf-reply-text]"
        );

        if (!responseElement) return "";

        return responseElement.innerText.trim();

    }

    // =========================================================
    // CHECK WHETHER CLAUDE IS STILL GENERATING
    // =========================================================

    function isClaudeGenerating() {

        const stopButton = document.querySelector(
            [
                'button[aria-label*="Stop" i]',
                'button[data-testid*="stop" i]',
                'button[data-testid*="cancel" i]'
            ].join(",")
        );

        if (stopButton && isVisible(stopButton)) {
            return true;
        }

        return false;

    }

    // =========================================================
    // WAIT FOR CLAUDE RESPONSE
    // =========================================================

    async function waitForClaudeResponse(previousMessageCount, jobId) {

        const START_TIMEOUT = 60000;
        const RESPONSE_TIMEOUT = 180000;
        const STABLE_DURATION = 3500;
        const CHECK_INTERVAL = 500;

        const startTime = Date.now();

        let responseMessage = null;
        let previousText = "";
        let lastChangeTime = Date.now();

        await bridgeLog(
            "WAITING FOR CLAUDE RESPONSE",
            {
                id: jobId,
                previousMessageCount
            }
        );

        while (Date.now() - startTime < RESPONSE_TIMEOUT) {

            const messages = getAssistantMessages();

            if (messages.length > previousMessageCount) {

                responseMessage = messages[messages.length - 1];

                const currentText =
                    getAssistantResponse(responseMessage);

                if (currentText) {

                    if (currentText !== previousText) {

                        previousText = currentText;
                        lastChangeTime = Date.now();

                        await bridgeLog(
                            "CLAUDE RESPONSE UPDATED",
                            {
                                id: jobId,
                                responseLength: currentText.length
                            }
                        );

                    }

                    const stableFor =
                        Date.now() - lastChangeTime;

                    if (
                        stableFor >= STABLE_DURATION &&
                        !isClaudeGenerating()
                    ) {

                        return currentText;

                    }

                }

            } else if (Date.now() - startTime > START_TIMEOUT) {

                throw new Error(
                    "Timed out waiting for Claude to start responding."
                );

            }

            await new Promise(resolve =>
                setTimeout(resolve, CHECK_INTERVAL)
            );

        }

        throw new Error(
            "Timed out waiting for Claude response to finish."
        );

    }

    // =========================================================
    // PROCESS ONE CLAUDE JOB
    // =========================================================

    async function processClaudeJob(job) {
		
		bridgeLog("PROCESS CLAUDE JOB STARTED", {
					id: job?.id,
					prompt: job?.prompt
				});

        if (!job || !job.id || typeof job.prompt !== "string") {

            throw new Error("Invalid Claude job received from Node.");

        }

        await bridgeLog(
            "PROCESSING CLAUDE JOB",
            {
                id: job.id,
                prompt: job.prompt
            }
        );

        const previousMessageCount =
            getAssistantMessages().length;

        try {

            // INSERT PROMPT AND SUBMIT

            await insertClaudePrompt(job.prompt);

            // WAIT FOR CLAUDE RESPONSE

            const responseText = await waitForClaudeResponse(
                previousMessageCount,
                job.id
            );

            // RETURN RESPONSE TO NODE

            await completeClaudeJob(
                job.id,
                responseText
            );

            console.log(
                "[CLAUDE BRIDGE] Response completed:",
                job.id
            );

        } catch (error) {

            await bridgeLog(
                "CLAUDE JOB FAILED",
                {
                    id: job.id,
                    error: String(error)
                }
            );

            try {

                await completeClaudeJob(
                    job.id,
                    "",
                    error.message || error
                );

            } catch (completionError) {

                await bridgeLog(
                    "FAILED TO REPORT JOB ERROR TO NODE",
                    {
                        id: job.id,
                        error: String(completionError)
                    }
                );

            }

        }

    }

    // =========================================================
    // POLL NODE FOR PROMPTS
    // =========================================================

    async function pollClaudeBridge() {

        if (
            location.hostname !== "claude.ai" ||
            bridgePolling ||
            processingJob
        ) {
            return;
        }

        bridgePolling = true;
        bridgePollCount++;

        try {

            if (bridgePollCount % 5 === 1) {

                await bridgeLog(
                    "Extension polling /next",
                    {
                        count: bridgePollCount
                    }
                );

            }

            const response = await fetch(
                `${CLAUDE_BRIDGE_URL}/next`,
                {
                    method: "GET",
                    cache: "no-store"
                }
            );

            if (!response.ok) {

                await bridgeLog(
                    "HTTP error from /next",
                    {
                        status: response.status
                    }
                );

                return;
            }

            const data = await response.json();

            if (!data.job) {
                return;
            }

            processingJob = true;

            await bridgeLog(
                "PROMPT RECEIVED FROM NODE",
                {
                    id: data.job.id,
                    prompt: data.job.prompt
                }
            );

            await processClaudeJob(data.job);

        } catch (error) {

            await bridgeLog(
                "BRIDGE POLLING ERROR",
                {
                    error: String(error)
                }
            );

        } finally {

            processingJob = false;
            bridgePolling = false;

        }

    }

    // =========================================================
    // START CLAUDE BRIDGE LISTENER
    // =========================================================

    if (location.hostname === "claude.ai") {

        bridgeLog(
            "Claude extension listener started",
            {
                url: location.href
            }
        );

        pollClaudeBridge();

        setInterval(
            pollClaudeBridge,
            1000
        );

    }

})();