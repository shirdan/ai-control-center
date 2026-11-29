import { execFileSync } from "node:child_process";
import path from "node:path";

const pickerScript = (filename: string): string =>
  path.resolve("src/inputmodule/windows", filename);

export function chooseFile(): string | null {
  const result = execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      pickerScript("file-picker.ps1")
    ],
    {
      encoding: "utf8",
      windowsHide: true
    }
  ).trim();

  return result || null;
}

export function chooseFiles(): string[] {
  const result = execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-ExecutionPolicy",
      "Bypass",
      "-File",
      pickerScript("file-picker-multiple.ps1")
    ],
    {
      encoding: "utf8",
      windowsHide: true
    }
  );

  return result
    .split(/\r?\n/)
    .map(file => file.trim())
    .filter(Boolean);
}
