import { join } from "node:path";

/**
 * Get the first-level subdirectory under vaultRoot for a file.
 */
export function projectDirOf(vaultRoot: string, file: { path: string } | null): string {
  if (!file) return vaultRoot;
  const segments = file.path.split("/");
  if (segments.length > 1) {
    return join(vaultRoot, segments[0]);
  }
  return vaultRoot;
}

export function isPermissionError(content: string): boolean {
  return content.includes("permissions") ||
    content.includes("haven't granted") ||
    content.includes("not allowed");
}
