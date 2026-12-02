import fs from "node:fs";
import path from "node:path";
import type { InputModuleConfig } from "./types.js";

const configPath = path.resolve(process.cwd(), "src/inputmodule/config.json");

export function loadConfig(): InputModuleConfig {
  const parsed = JSON.parse(fs.readFileSync(configPath, "utf8")) as InputModuleConfig;
  if (!parsed.github.owner || !parsed.github.repo || !parsed.github.branch) {
    throw new Error(`Incomplete GitHub settings in ${configPath}`);
  }
  return parsed;
}
