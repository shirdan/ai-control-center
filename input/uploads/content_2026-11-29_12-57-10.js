(() => {
  "use strict";

  // =========================================================
  // INITIALIZATION
  // =========================================================

  if (window.__copilotGoogleSignInHelperLoaded) return;
  window.__copilotGoogleSignInHelperLoaded = true;

  // =========================================================
  // CONFIGURATION
  // =========================================================

  const POLL_INTERVAL = 1000;

  let bridgePolling = false;
  let processingJob = false;
  let bridgePollCount = 0;

  // =========================================================
  // BACKGROUND WORKER COMMUNICATION
  // =========================================================

  function sendToCopilotWorker(type, payload = {}) {
    return new Promise((resolve, reject) => {
      if (!chrome?.runtime?.sendMessage) {
        reject(new Error("Chrome extension runtime is unavailable."));
        return;
      }

      chrome.runtime.sendMessage(
        { type, ...payload },
        (response) => {
          const runtimeError = chrome.runtime.lastError;

          if (runtimeError) {
            reject(new Error(runtimeError.message));
            return;
          }

          if (!response) {
            reject(new Error("Background worker returned no response."));
            return;
          }

          if (response.success === false) {
            reject(new Error(response.error || "Background worker request failed."));
            return;
          }

          // Support the worker's wrapped and unwrapped response formats.
          resolve(response.data ?? response.result ?? response);
        }
      );
    });
  }
  
	// =========================================================
	// MICROSOFT SIGN-IN — STAY SIGNED IN (YES)
	// =========================================================

	function clickStaySignedInYes() {
		const elements = [
			...document.querySelectorAll(
				"button, input[type='submit'], input[type='button'], a, div[role='button']"
			)
		];

		const yesButton = elements.find(el => {
			const text = (
				el.innerText ||
				el.textContent ||
				el.value ||
				""
			)
				.replace(/\s+/g, " ")
				.trim()
				.toLowerCase();

			const rect = el.getBoundingClientRect();
			const style = getComputedStyle(el);

			return (
				text === "yes" &&
				rect.width > 0 &&
				rect.height > 0 &&
				style.visibility !== "hidden" &&
				style.display !== "none" &&
				!el.disabled
			);
		});

		if (yesButton) {
			console.log(
				"[COPILOT] Stay signed in detected. Clicking YES:",
				yesButton
			);

			yesButton.click();
			return true;
		}

		return false;
	}
	
	// =========================================================
	// STAY SIGNED IN OBSERVER
	// =========================================================

	let copilotStaySignedInObserverStarted = false;

	function startCopilotStaySignedInObserver() {
		if (copilotStaySignedInObserverStarted) return;

		copilotStaySignedInObserverStarted = true;

		console.log(
			"[COPILOT] Stay signed in observer started:",
			location.href
		);

		const observer = new MutationObserver(() => {
			if (clickStaySignedInYes()) {
				console.log(
					"[COPILOT] Stay signed in — YES clicked."
				);

				observer.disconnect();
			}
		});

		observer.observe(document.documentElement, {
			childList: true,
			subtree: true
		});

		// Check immediately in case the button already exists.
		if (clickStaySignedInYes()) {
			console.log(
				"[COPILOT] Stay signed in — YES clicked."
			);

			observer.disconnect();
		}
	}

  // =========================================================
  // COPILOT CONFIGURATION
  // =========================================================

  const isCopilotPage = () =>
    location.hostname === "copilot.com" ||
    location.hostname === "www.copilot.com" ||
    location.hostname === "copilot.microsoft.com";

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
  // BRIDGE LOGGING THROUGH BACKGROUND WORKER
  // =========================================================

  async function bridgeLog(message, details = null) {
    try {
      await sendToCopilotWorker("COPILOT_BRIDGE_LOG", {
        message,
        details
      });
    } catch (error) {
      console.warn("[COPILOT CONTENT] Bridge log failed:", error.message);
    }
  }

  // =========================================================
  // SEND RESPONSE BACK TO NODE THROUGH BACKGROUND WORKER
  // =========================================================

  async function completeCopilotJob(id, responseText, error = null) {
    await sendToCopilotWorker("COPILOT_BRIDGE_COMPLETE", {
      id,
      response: responseText,
      error: error ? String(error) : null
    });

    await bridgeLog(
      error
        ? "JOB ERROR SENT TO NODE"
        : "COPILOT RESPONSE SENT TO NODE",
      {
        id,
        responseLength: responseText?.length || 0,
        error: error ? String(error) : null
      }
    );
  }

  // =========================================================
  // COPILOT EDITOR
  // =========================================================

  function getCopilotEditor() {
    return document.querySelector(
      '#searchInput, textarea[placeholder], ' +
      '[contenteditable="true"][role="textbox"]'
    );
  }

  // =========================================================
  // INSERT PROMPT INTO COPILOT
  // =========================================================

  async function insertCopilotPrompt(prompt) {
    const editor = getCopilotEditor();

    if (!editor) {
      throw new Error("Copilot prompt editor not found.");
    }

    editor.focus();

    if (
      editor instanceof HTMLInputElement ||
      editor instanceof HTMLTextAreaElement
    ) {
      const descriptor = Object.getOwnPropertyDescriptor(
        Object.getPrototypeOf(editor),
        "value"
      );

      if (descriptor?.set) {
        descriptor.set.call(editor, prompt);
      } else {
        editor.value = prompt;
      }
    } else {
      editor.textContent = prompt;
    }

    editor.dispatchEvent(
      new InputEvent("input", {
        bubbles: true,
        inputType: "insertText",
        data: prompt
      })
    );

    editor.dispatchEvent(
      new Event("change", { bubbles: true })
    );

    await bridgeLog(
      "PROMPT INSERTED INTO COPILOT EDITOR",
      { promptLength: prompt.length }
    );

    const timeout = 10000;
    const interval = 100;
    const started = Date.now();

    let sendButton = null;

    while (Date.now() - started < timeout) {
      sendButton = document.querySelector(
        [
          'button[type="submit"]',
          'button[aria-label*="Send" i]',
          'button[data-testid*="send" i]',
          'button[title*="Send" i]'
        ].join(",")
      );

      if (
        sendButton &&
        isVisible(sendButton) &&
        !sendButton.disabled &&
        sendButton.getAttribute("aria-disabled") !== "true"
      ) {
        break;
      }

      await new Promise(resolve => setTimeout(resolve, interval));
    }

    if (
      sendButton &&
      !sendButton.disabled &&
      sendButton.getAttribute("aria-disabled") !== "true"
    ) {
      sendButton.click();
    } else {
      editor.dispatchEvent(
        new KeyboardEvent("keydown", {
          key: "Enter",
          code: "Enter",
          bubbles: true,
          cancelable: true
        })
      );

      editor.dispatchEvent(
        new KeyboardEvent("keyup", {
          key: "Enter",
          code: "Enter",
          bubbles: true,
          cancelable: true
        })
      );
    }

    await bridgeLog(
      "COPILOT PROMPT SUBMITTED",
      {
        promptLength: prompt.length,
        sendButtonFound: !!sendButton
      }
    );
  }

  // =========================================================
  // RESPONSE HELPERS
  // =========================================================


	function getAssistantMessages() {
	  const selectors = [
		'[data-testid="assistant-message"]',
		'[data-testid*="assistant-message"]',
		'[data-testid*="response-message"]',
		'[data-message-author="assistant"]',
		'[data-author="assistant"]',
		'[class*="assistant-message"]',
		'[class*="response-message"]',
		'cib-message[author="bot"]',

		// Confirmed Copilot response element
		'[data-testid="markdown-reply"]'
	  ];

	  const elements = new Set();

	  for (const selector of selectors) {
		document.querySelectorAll(selector).forEach(element => {
		  if (isVisible(element)) {
			elements.add(element);
		  }
		});
	  }

	  return [...elements];
	}



	function getAssistantResponse(message) {
	  if (!message) return "";

	  // Confirmed Copilot response element
	  if (message.matches('[data-testid="markdown-reply"]')) {
		return normalizedText(message);
	  }

	  const responseElement = message.querySelector(
		[
		  '[data-testid="markdown-reply"]',
		  "[data-perf-reply-text]",
		  '[data-testid*="message-content"]',
		  '[class*="message-content"]',
		  '[class*="response-content"]'
		].join(",")
	  );

	  return normalizedText(responseElement || message);
	}
	
	
	  // =========================================================
	  // MICROSOFT COPILOT SIGN-IN
	  // =========================================================
	  function clickCopilotSignIn() {
		const selectors = [
		  'a[aria-label="Sign in"][href*="/login"]',
		  'button[aria-label="Sign In"]',
		  'button'
		];

		for (const selector of selectors) {
		  const elements = [...document.querySelectorAll(selector)];

		  const signInButton = elements.find(el => {
			const text = (el.innerText || "").trim().toLowerCase();

			const rect = el.getBoundingClientRect();
			const style = getComputedStyle(el);

			return (
			  (text === "sign in" ||
				el.getAttribute("aria-label")?.toLowerCase() === "sign in") &&
			  rect.width > 0 &&
			  rect.height > 0 &&
			  style.visibility !== "hidden" &&
			  style.display !== "none" &&
			  !el.disabled
			);
		  });

		  if (signInButton) {
			console.log("[COPILOT] Clicking Microsoft sign-in:", signInButton);

			signInButton.click();

			return true;
		  }
		}

		return false;
	  }
	  
	 // =========================================================
	// MICROSOFT SIGN-IN — CONTINUE WITH GOOGLE
	// =========================================================

	function clickContinueWithGoogle() {
		const elements = [
			...document.querySelectorAll("button, a, div[role='button']")
		];

		const googleButton = elements.find(el => {
			const text = (el.innerText || el.textContent || "")
				.replace(/\s+/g, " ")
				.trim()
				.toLowerCase();

			const rect = el.getBoundingClientRect();
			const style = getComputedStyle(el);

			return (
				text === "continue with google" &&
				rect.width > 0 &&
				rect.height > 0 &&
				style.visibility !== "hidden" &&
				style.display !== "none" &&
				!el.disabled
			);
		});

		if (googleButton) {
			console.log(
				"[COPILOT] Clicking Continue with Google:",
				googleButton
			);

			googleButton.click();
			return true;
		}

		return false;
	} 
	
	let copilotGoogleObserverStarted = false;

	function startCopilotGoogleObserver() {
		if (copilotGoogleObserverStarted) return;

		copilotGoogleObserverStarted = true;

		console.log(
			"[COPILOT] Google continuation observer started:",
			location.href
		);

		const observer = new MutationObserver(() => {
			if (clickContinueWithGoogle()) {
				console.log(
					"[COPILOT] Continue with Google clicked."
				);

				observer.disconnect();
			}
		});

		observer.observe(document.documentElement, {
			childList: true,
			subtree: true
		});

		// Check the page immediately too.
		if (clickContinueWithGoogle()) {
			console.log(
				"[COPILOT] Continue with Google clicked."
			);

			observer.disconnect();
		}
	}
	  

	let copilotSignInObserverStarted = false;

	function startCopilotSignInObserver() {
	  if (copilotSignInObserverStarted) return;

	  copilotSignInObserverStarted = true;

	  const observer = new MutationObserver(() => {
		if (clickCopilotSignIn()) {
		  console.log("[COPILOT] Sign-in action triggered.");
		  observer.disconnect();
		}
	  });

	  observer.observe(document.documentElement, {
		childList: true,
		subtree: true
	  });

	  // Check immediately as well.
	  if (clickCopilotSignIn()) {
		console.log("[COPILOT] Sign-in action triggered.");
		observer.disconnect();
	  }
	}

  // =========================================================
  // CHECK WHETHER COPILOT IS STILL GENERATING
  // =========================================================

  function isCopilotGenerating() {
    const stopButton = document.querySelector(
      [
        'button[aria-label*="Stop" i]',
        'button[data-testid*="stop" i]',
        'button[title*="Stop" i]'
      ].join(",")
    );

    return !!(stopButton && isVisible(stopButton));
  }

  // =========================================================
  // WAIT FOR COPILOT RESPONSE
  // =========================================================

  async function waitForCopilotResponse(previousMessageCount, jobId) {
    const START_TIMEOUT = 60000;
    const RESPONSE_TIMEOUT = 180000;
    const STABLE_DURATION = 3500;
    const CHECK_INTERVAL = 500;

    const startTime = Date.now();

    let previousText = "";
    let lastChangeTime = Date.now();

    await bridgeLog(
      "WAITING FOR COPILOT RESPONSE",
      { id: jobId, previousMessageCount }
    );

    while (Date.now() - startTime < RESPONSE_TIMEOUT) {
      const messages = getAssistantMessages();

      if (messages.length > previousMessageCount) {
        const responseMessage = messages[messages.length - 1];
        const currentText = getAssistantResponse(responseMessage);

        if (currentText) {
          if (currentText !== previousText) {
            previousText = currentText;
            lastChangeTime = Date.now();

            await bridgeLog(
              "COPILOT RESPONSE UPDATED",
              {
                id: jobId,
                responseLength: currentText.length
              }
            );
          }

          const stableFor = Date.now() - lastChangeTime;

          if (
            stableFor >= STABLE_DURATION &&
            !isCopilotGenerating()
          ) {
            return currentText;
          }
        }
      } else if (Date.now() - startTime > START_TIMEOUT) {
        throw new Error(
          "Timed out waiting for Copilot to start responding."
        );
      }

      await new Promise(resolve =>
        setTimeout(resolve, CHECK_INTERVAL)
      );
    }

    throw new Error(
      "Timed out waiting for Copilot response to finish."
    );
  }

  // =========================================================
  // PROCESS ONE COPILOT JOB
  // =========================================================
	async function processCopilotJob(job) {
	  if (
		!job ||
		!job.id ||
		typeof job.prompt !== "string"
	  ) {
		throw new Error("Invalid Copilot job received from Node.");
	  }

	  await bridgeLog(
		"PROCESSING COPILOT JOB",
		{
		  id: job.id,
		  prompt: job.prompt
		}
	  );

	  const previousMessageCount = getAssistantMessages().length;

	  try {
		await insertCopilotPrompt(job.prompt);

		const responseText = await waitForCopilotResponse(
		  previousMessageCount,
		  job.id
		);

		await completeCopilotJob(
		  job.id,
		  responseText
		);

		console.log(
		  "[COPILOT CONTENT] Response completed:",
		  job.id
		);

	  } catch (error) {
		await bridgeLog(
		  "COPILOT JOB FAILED",
		  {
			id: job.id,
			error: String(error)
		  }
		);

		try {
		  await completeCopilotJob(
			job.id,
			"",
			error.message || error
		  );
		} catch (completionError) {
		  console.error(
			"[COPILOT CONTENT] Failed to report job error:",
			completionError
		  );
		}
	  }
	}

  // =========================================================
  // POLL NODE FOR PROMPTS THROUGH BACKGROUND WORKER
  // =========================================================

  async function pollCopilotBridge() {
    if (
      !isCopilotPage() ||
      bridgePolling ||
      processingJob
    ) {
      return;
    }

    bridgePolling = true;
    bridgePollCount++;

    try {
      // The background worker performs the actual HTTP GET /next.
      const data = await sendToCopilotWorker(
        "COPILOT_BRIDGE_NEXT"
      );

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

      await processCopilotJob(data.job);

    } catch (error) {
      console.error(
        "[COPILOT CONTENT] Polling error:",
        error
      );

    } finally {
      processingJob = false;
      bridgePolling = false;
    }
  }

	// =========================================================
	// START MICROSOFT LOGIN OBSERVERS
	// =========================================================

	const isMicrosoftLoginPage =
		location.hostname === "login.live.com" ||
		location.hostname === "login.microsoftonline.com";

	if (isMicrosoftLoginPage) {

		startCopilotGoogleObserver();

		startCopilotStaySignedInObserver();

	}

  // =========================================================
  // START COPILOT BRIDGE LISTENER
  // =========================================================

  if (isCopilotPage()) {  
	startCopilotSignInObserver();
    console.log(
      "[COPILOT CONTENT] CONTENT SCRIPT STARTED",
      location.href
    );

    bridgeLog(
      "Copilot extension listener started",
      { url: location.href }
    );

    pollCopilotBridge();

    setInterval(
      pollCopilotBridge,
      POLL_INTERVAL
    );
  }

  // =========================================================
  // DEBUG INTERFACE
  // =========================================================

  window.__COPILOT_DEBUG__ = {
    pollBridge: pollCopilotBridge,

    stats() {
      return {
        bridgePollCount,
        bridgePolling,
        processingJob,
        hostname: location.hostname,
        editorFound: !!getCopilotEditor(),
        assistantMessageCount: getAssistantMessages().length
      };
    },

    pageInfo() {
      return {
        url: location.href,
        hostname: location.hostname,
        title: document.title,
        readyState: document.readyState
      };
    }
  };

})();
