(() => {
    if (window.__geminiSignInHelperLoaded) return;
    window.__geminiSignInHelperLoaded = true;

    // Individual flags prevent one sign-in step from blocking the next.
    let signInClicked = false;
    let googleAccountClicked = false;
    let tryAnotherWayClicked = false;
    let windowsHelloClicked = false;
	let useYourPasskeyClicked = false;
	let continueClicked = false;

    const log = (message) =>
        console.log("[Gemini sign-in] " + message);

    // =========================================================
    // PYTHON AUTOMATION REQUEST
    // =========================================================

    function launchGeminiPythonHelper() {

        console.log(
            "[GEMINI CONTENT] Requesting Windows automation from background."
        );

        chrome.runtime.sendMessage(
            {
                action: "GEMINI_WINDOWS_SELECTED"
            },
            (response) => {

                if (chrome.runtime.lastError) {

                    console.error(
                        "[GEMINI CONTENT] Background messaging error:",
                        chrome.runtime.lastError.message
                    );

                    return;
                }

                console.log(
                    "[GEMINI CONTENT] Background response:",
                    response
                );
            }
        );
    }

    function testBackgroundWorkerConnection() {

        console.log(
            "[GEMINI CONTENT] Sending test request to background."
        );

        chrome.runtime.sendMessage(
            {
                action: "TEST_BACKGROUND_WORKER"
            },
            response => {

                if (chrome.runtime.lastError) {

                    console.error(
                        "[GEMINI CONTENT] Connection error:",
                        chrome.runtime.lastError.message
                    );

                    return;
                }

                console.log(
                    "[GEMINI CONTENT] Background response:",
                    response
                );
            }
        );
    }

    function testBackgroundWorkerConnectionNativeHostConnect() {
        console.log(
            "[GEMINI CONTENT] Testing Native Host connection through background."
        );

        chrome.runtime.sendMessage(
            {
                action: "TEST_NATIVE_HOST_CONNECTION"
            },
            response => {

                if (chrome.runtime.lastError) {

                    console.error(
                        "[GEMINI CONTENT] Native Host test error:",
                        chrome.runtime.lastError.message
                    );

                    return;
                }

                console.log(
                    "[GEMINI CONTENT] Native Host test response:",
                    response
                );
            }
        );
    }

    // =========================================================
    // COMMON HELPERS
    // =========================================================

    const isVisible = (element) => {
        if (!(element instanceof HTMLElement)) return false;

        const style = getComputedStyle(element);
        const rect = element.getBoundingClientRect();

        return style.display !== "none" &&
            style.visibility !== "hidden" &&
            rect.width > 0 &&
            rect.height > 0;
    };

    const getText = (element) =>
        (element.innerText || element.textContent || "")
            .replace(/\s+/g, " ")
            .trim();

    const clickTarget = (element, message) => {
        if (!element) return false;

        log(message);
        element.click();

        return true;
    };

    // =========================================================
    // STEP 1: GEMINI SIGN-IN
    // =========================================================

    function clickGeminiSignIn() {

        if (location.hostname !== "gemini.google.com") {
            return false;
        }

        if (signInClicked) {
            return false;
        }

        const candidates = [
            ...document.querySelectorAll(
                'button, [role="button"], a, [role="link"]'
            )
        ];

        const target = candidates.find(element =>
            isVisible(element) &&
            /^sign in$/i.test(getText(element))
        );

        if (!target) return false;

        signInClicked = true;

        return clickTarget(
            target,
            "Clicking Gemini Sign in."
        );
    }

    // =========================================================
    // STEP 2: GOOGLE ACCOUNT SELECTION
    // =========================================================

    function clickGoogleAccount() {

        if (location.hostname !== "accounts.google.com") {
            return false;
        }

        if (googleAccountClicked) {
            return false;
        }

        const bodyText = document.body?.innerText || "";

        if (!/choose an account/i.test(bodyText)) {
            return false;
        }

        const identifiers = [
            ...document.querySelectorAll("[data-identifier]")
        ];

        for (const element of identifiers) {

            if (!isVisible(element)) continue;

            const email = element.getAttribute("data-identifier") || "";

            if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
                continue;
            }

            const target =
                element.closest('[role="link"], [role="button"], a, button')
                || element;

            if (!isVisible(target)) continue;

            googleAccountClicked = true;

            return clickTarget(
                target,
                "Selecting Google account: " + email
            );
        }

        log("Waiting for Google account.");

        return false;
    }

    // =========================================================
    // STEP 3: GOOGLE TRY ANOTHER WAY
    // =========================================================

    function clickGoogleTryAnotherWay() {

        if (location.hostname !== "accounts.google.com") {
            return false;
        }

        if (tryAnotherWayClicked) {
            return false;
        }

        const candidates = [
            ...document.querySelectorAll(
                'button, [role="button"], a, [role="link"]'
            )
        ];

        const target = candidates.find(element =>
            isVisible(element) &&
            /^try another way$/i.test(getText(element))
        );

        if (!target) return false;

        tryAnotherWayClicked = true;

        return clickTarget(
            target,
            "Clicking Google Try another way."
        );
    }
	
	// =========================================================
	// STEP 4: GOOGLE USE YOUR PASSKEY
	// =========================================================

	function clickGoogleUseYourPasskey() {

		if (location.hostname !== "accounts.google.com") {
			return false;
		}

		if (useYourPasskeyClicked) {
			return false;
		}

		const candidates = [
			...document.querySelectorAll(
				'button, [role="button"], a, [role="link"]'
			)
		];

		const target = candidates.find(element =>
			isVisible(element) &&
			/^use your passkey$/i.test(getText(element))
		);

		if (!target) return false;

		useYourPasskeyClicked = true;

		return clickTarget(
			target,
			"Clicking Google Use your passkey."
		);
	}
	
	// =========================================================
	// STEP 5: GOOGLE CONTINUE
	// =========================================================

	function clickGoogleContinue() {

		if (location.hostname !== "accounts.google.com") {
			return false;
		}

		if (continueClicked) {
			return false;
		}

		const candidates = [
			...document.querySelectorAll(
				'button, [role="button"], a, [role="link"]'
			)
		];

		const target = candidates.find(element =>
			isVisible(element) &&
			/^continue$/i.test(getText(element))
		);

		if (!target) return false;

		continueClicked = true;

		return clickTarget(
			target,
			"Clicking Google Continue."
		);
	}

    // =========================================================
    // STEP 4: WINDOWS HELLO SELECTION
    // =========================================================

    function clickWindowsHello() {

        if (location.hostname !== "accounts.google.com") {
            return false;
        }

        // Notify the background worker after selection.
        launchGeminiPythonHelper();

        return true;
    }

    // =========================================================
    // PAGE CHECK
    // =========================================================

    function checkPage() {

        if (location.hostname === "gemini.google.com") {

            clickGeminiSignIn();

        } else if (location.hostname === "accounts.google.com") {

            if (clickGoogleAccount()) return;

            if (clickGoogleTryAnotherWay()) return;
			
			if (clickGoogleUseYourPasskey()) return;
			
			if (clickGoogleContinue()) return;

            if (clickWindowsHello()) return;

        }
    }

    // =========================================================
    // MUTATION OBSERVER
    // =========================================================

    const observer = new MutationObserver(checkPage);

    if (document.documentElement) {
        observer.observe(document.documentElement, {
            childList: true,
            subtree: true,
            attributes: true
        });
    }

    checkPage();

    // =========================================================
    // BACKGROUND WORKER CONNECTION TEST
    // =========================================================

    testBackgroundWorkerConnection();

    // Native Host test is intentionally not called automatically.
    // Native Host automation now launches only after Windows Hello
    // is selected in clickWindowsHello().

    // =========================================================
    // TIMEOUT
    // =========================================================

    window.setTimeout(() => {
        observer.disconnect();
        log("Page observer stopped.");
    }, 120000);

})();