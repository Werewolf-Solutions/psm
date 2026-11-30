import { userInfo } from "node:os";

/**
 * The audit actor for changes made through the local cockpit: `local:<username>`.
 *
 * `os.userInfo()` throws when the process uid has no passwd entry, which is the
 * normal case inside psm's own task sandbox (it runs as the host uid in a stock
 * image). Falling back keeps those requests working instead of failing with 400.
 * The name only labels who acted; it never grants anything.
 */
export function localActor(): string {
  let name = "";
  try { name = userInfo().username; } catch { /* no passwd entry for this uid */ }
  if (!name) name = process.env.USER || process.env.LOGNAME || `uid-${process.getuid?.() ?? "unknown"}`;
  return `local:${name}`;
}
