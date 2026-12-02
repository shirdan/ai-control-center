import fs from "node:fs";
import path from "node:path";
import { loadConfig } from "./config.js";
import type { GitHubUploadResult } from "./types.js";

async function getToken(): Promise<string> {
  const helper = path.resolve("src/inputmodule/windows/credential.ps1");
  const { execFileSync } = await import("node:child_process");
  const token = execFileSync("powershell.exe", [
    "-NoProfile", "-ExecutionPolicy", "Bypass", "-File", helper, "-Mode", "Get"
  ], { encoding: "utf8", windowsHide: true }).trim();
  if (!token) throw new Error("GitHub token not found in Windows Credential Manager. Run npm run inputmodule:token.");
  return token;
}

export async function uploadFile(localFile: string, targetDir: string, commitMessage: string, targetName?: string): Promise<GitHubUploadResult> {
  const cfg = loadConfig();
  const token = await getToken();
  const name = targetName ?? path.basename(localFile);
  const repoPath = `${targetDir.replace(/^\/+|\/+$/g, "")}/${name}`.replace(/\\/g, "/");
  const apiUrl = `https://api.github.com/repos/${cfg.github.owner}/${cfg.github.repo}/contents/${repoPath.split("/").map(encodeURIComponent).join("/")}`;
  const content = fs.readFileSync(localFile).toString("base64");

  const response = await fetch(apiUrl, {
    method: "PUT",
    headers: {
      "Authorization": `Bearer ${token}`,
      "Accept": "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      message: commitMessage,
      content,
      branch: cfg.github.branch
    })
  });

  const data = await response.json() as any;
  if (!response.ok) {
    throw new Error(`GitHub upload failed (${response.status}): ${data?.message ?? response.statusText}`);
  }
  const fileUrl = `https://github.com/${cfg.github.owner}/${cfg.github.repo}/blob/${cfg.github.branch}/${repoPath}`;
  return { fileUrl, commitUrl: data?.commit?.html_url ?? "", path: repoPath };
}
