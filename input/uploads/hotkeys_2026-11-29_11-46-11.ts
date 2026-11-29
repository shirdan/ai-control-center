import { spawn } from "node:child_process";
import path from "node:path";

export type HotkeyCallback = (key: "U" | "S" | "Y") => void;

export function startHotkeys(onHotkey: HotkeyCallback): () => void {
  const script = path.resolve("src/inputmodule/windows/hotkeys.ps1");

  const ps = spawn(
    "powershell.exe",
    [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      script
    ],
    {
      windowsHide: true
    }
  );

  ps.stdout.setEncoding("utf8");

  let pending = "";

  ps.stdout.on("data", chunk => {
    pending += chunk;

    const lines = pending.split(/\r?\n/);
    pending = lines.pop() ?? "";

    for (const line of lines) {
      const key = line.trim();

      if (key === "U" || key === "S" || key === "Y") {
        onHotkey(key);
      }
    }
  });

  ps.stderr.on("data", data => {
    console.error(
      "[InputModule hotkeys]",
      String(data).trim()
    );
  });

  ps.on("error", err => {
    console.error(
      "[InputModule] Hotkey helper failed:",
      err.message
    );
  });

  ps.on("exit", code => {
    if (code !== 0 && code !== null) {
      console.error(
        `[InputModule] Hotkey helper exited with code ${code}`
      );
    }
  });

  console.log(
    "[InputModule] Global shortcuts active:"
  );
  console.log("  Ctrl + Alt + U = Upload one file");
  console.log("  Ctrl + Alt + S = Capture screenshot");
  console.log("  Ctrl + Alt + Y = Upload multiple files");

  return () => {
    if (!ps.killed) {
      ps.kill();
    }
  };
}
