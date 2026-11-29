import fs from "node:fs";
import path from "node:path";
import os from "node:os";

import { loadConfig } from "./config.js";
import { chooseFile, chooseFiles } from "./filePicker.js";
import { captureAndPreview, closePreview } from "./screenshot.js";
import { uploadFile } from "./github.js";
import { copyToClipboard } from "./clipboard.js";
import {
  makeCommitMessage,
  makeScreenshotName,
  makeUploadName
} from "./naming.js";
import { startHotkeys } from "./hotkeys.js";

const root = path.resolve("bin/github");
const config = loadConfig();

const NORMAL_PRIORITY = os.constants.priority.PRIORITY_NORMAL;
const HIGH_PRIORITY = os.constants.priority.PRIORITY_HIGH;

const GITHUB_BASE = "https://github.com/shirdan/ai-control-center/blob/main";
const GITHUB_RAW_BASE = "https://raw.githubusercontent.com/shirdan/ai-control-center/main"

function githubFileUrl(remoteFolder: string, filename: string): string {
  const cleanFolder = remoteFolder.replace(/^\/+|\/+$/g, "");
  const encodedFilename = encodeURIComponent(filename);

  return `${GITHUB_BASE}/${cleanFolder}/${encodedFilename}`;
}

function githubRawFileUrl(remoteFolder: string, filename: string): string {
  const cleanFolder = remoteFolder.replace(/^\/+|\/+$/g, "");
  const encodedFilename = encodeURIComponent(filename);

  return `${GITHUB_RAW_BASE}/${cleanFolder}/${encodedFilename}`;
}

/* =========================================================
   PROCESS PRIORITY
   ========================================================= */

function setModulePriority(priority: number): void {
  try {
    os.setPriority(process.pid, priority);
  } catch {
    // Priority adjustment is best-effort.
  }
}

/* =========================================================
   TASK DISPATCHER
   Sequential execution; no overlapping upload tasks.
   ========================================================= */

type InputTask = {
  name: string;
  run: () => Promise<void>;
};

const taskQueue: InputTask[] = [];
let dispatcherRunning = false;

function dispatchTask(name: string, run: () => Promise<void>): void {
  taskQueue.push({ name, run });
  void processTaskQueue();
}

async function processTaskQueue(): Promise<void> {
  if (dispatcherRunning) return;

  dispatcherRunning = true;
  setModulePriority(HIGH_PRIORITY);

  try {
    while (taskQueue.length > 0) {
      const task = taskQueue.shift();
      if (!task) continue;

      try {
        await task.run();
      } catch {
        // Individual task handlers report their own FAILED status.
      }
    }
  } finally {
    dispatcherRunning = false;
    setModulePriority(NORMAL_PRIORITY);

    // Process any task added while the queue was finishing.
    if (taskQueue.length > 0) {
      void processTaskQueue();
    }
  }
}

/* =========================================================
   SINGLE FILE UPLOAD
   ========================================================= */

async function uploadSelectedFile(): Promise<void> {
  const selected = chooseFile();
  if (!selected) return;

  const name = makeUploadName(selected);
  const stagedDir = path.join(root, "uploads");
  const stagedPath = path.join(stagedDir, name);
  const fileUrl = githubRawFileUrl(config.paths.uploads, name);

  try {
    fs.mkdirSync(stagedDir, { recursive: true });
    fs.copyFileSync(selected, stagedPath);

    const result = await uploadFile(
      stagedPath,
      config.paths.uploads,
      makeCommitMessage(name, false),
      name
    );

    copyToClipboard(fileUrl);
    console.log(`${fileUrl} DONE`);
  } catch {
    console.log(`${fileUrl} FAILED`);
  }
  console.log("-------------------------------");
}

/* =========================================================
   MULTIPLE FILE UPLOAD
   Sequentially processes each selected file.
   ========================================================= */

async function uploadSelectedFiles(): Promise<void> {
  const selectedFiles = chooseFiles();
  if (selectedFiles.length === 0) return;

  const stagedDir = path.join(root, "uploads");
  fs.mkdirSync(stagedDir, { recursive: true });

  const uploadedUrls: string[] = [];

  for (const selected of selectedFiles) {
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

    const fileUrl = githubRawFileUrl(config.paths.uploads, name);

    try {
      fs.copyFileSync(selected, stagedPath);

      const result = await uploadFile(
        stagedPath,
        config.paths.uploads,
        makeCommitMessage(name, false),
        name
      );

      uploadedUrls.push(fileUrl);
	  console.log(`${fileUrl} DONE`);
    } catch {
      console.log(`${fileUrl} FAILED`);
    }
  }

  if (uploadedUrls.length > 0) {
    copyToClipboard(uploadedUrls.join("\r\n"));
  }
  
  console.log("-------------------------------");
}

/* =========================================================
   SCREENSHOT
   ========================================================= */

async function captureScreenshot(): Promise<void> {
  const dir = path.join(root, "screenshots");
  fs.mkdirSync(dir, { recursive: true });

  const name = makeScreenshotName();
  const file = path.join(dir, name);
  const fileUrl = githubFileUrl(config.paths.screenshots, name);

  let previewPid: number | undefined;

  try {
    // Capture the screenshot and open its preview.
    previewPid = captureAndPreview(file);

    // Upload immediately; no confirmation dialog.
    const result = await uploadFile(
      file,
      config.paths.screenshots,
      makeCommitMessage(name, true),
      name
    );

    copyToClipboard(result.fileUrl);
    console.log(`${result.fileUrl} DONE`);
  } catch {
    console.log(`${fileUrl} FAILED`);
  } finally {
    // Close the preview after upload completes or fails.
    if (previewPid !== undefined) {
      closePreview(previewPid);
    }

    console.log("-------------------------------");
  }
}


/* =========================================================
   TOKEN CONFIGURATION
   ========================================================= */

async function configureToken(): Promise<void> {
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

  console.log("GitHub token saved in Windows Credential Manager.");
}

/* =========================================================
   MAIN
   ========================================================= */

async function main(): Promise<void> {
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

  console.log("[InputModule] Running. Hotkeys: Ctrl+Alt+U / S / Y");
}

void main().catch(() => {
  // Keep unexpected startup failures concise.
  console.error("[InputModule] Startup failed.");
  process.exitCode = 1;
});
