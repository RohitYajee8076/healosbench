import { createHash } from "crypto";

export function getPromptHash(content: string): string {
  return createHash("sha256").update(content).digest("hex").slice(0, 16);
}
