import { homedir } from "node:os";
import { join, resolve } from "node:path";

export function escolherVault(): string {
  return resolve(process.env["AGORA_VAULT"] || join(homedir(), "Documents", "agora-vault"));
}
