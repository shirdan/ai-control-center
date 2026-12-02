import { execFileSync } from "node:child_process";

export function copyToClipboard(value: string): void {
  // Encode the PowerShell command to safely handle URLs and special characters.
  const script = `Set-Clipboard -Value '${value.replace(/'/g, "''")}'`;

  const encodedCommand = Buffer
    .from(script, "utf16le")
    .toString("base64");

  execFileSync(
    "powershell.exe",
    [
      "-NoProfile",
      "-NonInteractive",
      "-EncodedCommand",
      encodedCommand
    ],
    {
      windowsHide: true,
      stdio: "ignore"
    }
  );
}
