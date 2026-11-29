
import fs from "node:fs";
import path from "node:path";
import os from "node:os";

import { loadConfig } from "./config.js";
import { chooseFile, chooseFiles } from "./filePicker.js";
import { captureAndConfirm } from "./screenshot.js";
import { uploadFile } from "./github.js";
import { copyToClipboard } from "./clipboard.js";
import {
  makeCommitMessage,
  makeScreenshotName,
  makeUploadName
} from "./naming.js";
import { notify } from "./notifications.js";
import { startHotkeys } from "./hotkeys.js";

const root = path.resolve("bin/github");
const config = loadConfig();

/* =========================================================
   PROCESS PRIORITY
   ========================================================= */

const NORMAL_PRIORITY = os.constants.priority.PRIORITY_NORMAL;
const HIGH_PRIORITY = os.constants.priority.PRIORITY_HIGH;

function setModulePriority(priority: number) {
  try {
    os.setPriority(process.pid, priority);

    console.log(
      `[InputModule] Process priority: ${
        priority === HIGH_PRIORITY ? "HIGH" : "NORMAL"
      }`
    );
  } catch (error) {
    console.error("[InputModule] Could not change process priority:", error);
  }
}

/* =========================================================
   TASK DISPATCHER
   - One task at a time
   - No overlapping uploads
   - HIGH process priority while tasks are executing
   - Queue hotkey tasks until current task finishes
   ========================================================= */

type InputTask = {
  name: string;
  run: () => Promise<void>;
};

const taskQueue: InputTask[] = [];

let dispatcherRunning = false;

function dispatchTask(name: string, run: () => Promise<void>) {
  taskQueue.push({ name, run });

  console.log(
    `[InputModule] Task dispatched: ${name} | Queue: ${taskQueue.length}`
  );

  void processTaskQueue();
}

async function processTaskQueue() {
  if (dispatcherRunning) return;

  dispatcherRunning = true;

  setModulePriority(HIGH_PRIORITY);

  try {
    while (taskQueue.length > 0) {
      const task = taskQueue.shift();

      if (!task) continue;

      console.log(`[InputModule] TASK START: ${task.name}`);

      try {
        await task.run();

        console.log(`[InputModule] TASK COMPLETE: ${task.name}`);
      } catch (error) {
        console.error(`[InputModule] TASK FAILED: ${task.name}`, error);

        notify(
          "Input Module — task error",
          error instanceof Error ? error.message : String(error)
        );
      }
    }
  } finally {
    dispatcherRunning = false;

    setModulePriority(NORMAL_PRIORITY);

    console.log("[InputModule] Dispatcher idle.");

    // Handle a task that may have been added while the dispatcher
    // was finishing its final task.
    if (taskQueue.length > 0) {
      void processTaskQueue();
    }
  }
}

/* =========================================================
   SINGLE FILE UPLOAD
   ========================================================= */

async function uploadSelectedFile() {
  const selected = chooseFile();

  if (!selected) {
    console.log("[InputModule] Single-file upload cancelled.");
    return;
  }

  const stagedDir = path.join(root, "uploads");

  fs.mkdirSync(stagedDir, { recursive: true });

  const stagedPath = path.join(
    stagedDir,
    makeUploadName(selected)
  );

  fs.copyFileSync(selected, stagedPath);

  const name = path.basename(stagedPath);

  const result = await uploadFile(
    stagedPath,
    config.paths.uploads,
    makeCommitMessage(name, false),
    name
  );

  copyToClipboard(result.fileUrl);

  notify(
    "Input Module",
    `Uploaded successfully.\nURL copied to clipboard:\n${result.fileUrl}`
  );
}

/* =========================================================
   MULTIPLE FILE UPLOAD
   - Sequential upload
   - Current batch remains together
   ========================================================= */

async function uploadSelectedFiles() {
  const selectedFiles = chooseFiles();

  if (selectedFiles.length === 0) {
    console.log("[InputModule] Multi-file upload cancelled.");
    return;
  }

  const stagedDir = path.join(root, "uploads");

  fs.mkdirSync(stagedDir, { recursive: true });

  const uploadedUrls: string[] = [];
  const errors: string[] = [];

  console.log(
    `[InputModule] Batch started: ${selectedFiles.length} file(s)`
  );

  for (const selected of selectedFiles) {
    try {
      let name = makeUploadName(selected);
      let stagedPath = path.join(stagedDir, name);

      // Avoid collisions in the local staging folder.
      let counter = 1;

      while (fs.existsSync(stagedPath)) {
        const ext = path.extname(name);
        const base = path.basename(name, ext);

        name = `${base}-${counter++}${ext}`;
        stagedPath = path.join(stagedDir, name);
      }

      fs.copyFileSync(selected, stagedPath);

      console.log(`[InputModule] Uploading: ${name}`);

      const result = await uploadFile(
        stagedPath,
        config.paths.uploads,
        makeCommitMessage(name, false),
        name
      );

      uploadedUrls.push(result.fileUrl);

      console.log(`[InputModule] Uploaded: ${name}`);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : String(error);

      errors.push(`${path.basename(selected)}: ${message}`);

      console.error(
        `[InputModule] Failed: ${path.basename(selected)}`,
        error
      );
    }
  }

  if (uploadedUrls.length > 0) {
    copyToClipboard(uploadedUrls.join("\r\n"));
  }

  const summary = [
    `Selected: ${selectedFiles.length}`,
    `Uploaded: ${uploadedUrls.length}`,
    `Failed: ${errors.length}`,

    uploadedUrls.length > 0
      ? "\nSuccessful GitHub URLs copied to clipboard."
      : "",

    errors.length > 0
      ? "\nErrors:\n" + errors.join("\n")
      : ""
  ].join("\n");

  notify("Input Module - Multiple Upload", summary);
}

/* =========================================================
   SCREENSHOT
   ========================================================= */

async function captureScreenshot() {
  const dir = path.join(root, "screenshots");

  fs.mkdirSync(dir, { recursive: true });

  const name = makeScreenshotName();

  const file = path.join(dir, name);

  const accepted = captureAndConfirm(file);

  if (!accepted) {
    try {
      fs.unlinkSync(file);
    } catch {
      // File may not exist.
    }

    console.log("[InputModule] Screenshot cancelled.");

    return;
  }

  const result = await uploadFile(
    file,
    config.paths.screenshots,
    makeCommitMessage(name, true),
    name
  );

  copyToClipboard(result.fileUrl);

  notify(
    "Input Module",
    `Screenshot uploaded. URL copied:\n${result.fileUrl}`
  );
}

/* =========================================================
   TOKEN CONFIGURATION
   ========================================================= */

async function configureToken() {
  const credentialScript = path.resolve(
    "src/inputmodule/windows/credential.ps1"
  );

  const { spawnSync } = await import("node:child_process");

  const result = spawnSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      credentialScript,
      "-Mode",
      "Set"
    ],
    {
      stdio: "inherit",
      windowsHide: false
    }
  );

  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }

  console.log(
    "GitHub token saved in Windows Credential Manager."
  );
}

/* =========================================================
   MAIN
   ========================================================= */

async function main() {
  if (process.argv.includes("--set-token")) {
    await configureToken();
    return;
  }

  if (process.argv.includes("--upload-once")) {
    dispatchTask("Single upload", uploadSelectedFile);
    return;
  }

  if (process.argv.includes("--screenshot-once")) {
    dispatchTask("Screenshot", captureScreenshot);
    return;
  }

  startHotkeys((key) => {
    if (key === "U") {
      dispatchTask("Single upload", uploadSelectedFile);
    }

    if (key === "S") {
      dispatchTask("Screenshot", captureScreenshot);
    }

    if (key === "Y") {
      dispatchTask("Multiple upload", uploadSelectedFiles);
    }
  });

  console.log(
    "[InputModule] Running.\n" +
    "Ctrl+Alt+U: Single file upload\n" +
    "Ctrl+Alt+S: Screenshot\n" +
    "Ctrl+Alt+Y: Multiple file upload\n" +
    "Task dispatcher: sequential\n" +
    "Upload process priority: HIGH"
  );
}

void main().catch((error) => {
  console.error("[InputModule] Startup error:", error);
  process.exitCode = 1;
});
