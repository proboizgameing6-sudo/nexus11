export type Task = { text: string; done: boolean };
/** Pulls list items out of a model reply. */
export function parseTasks(reply: string): Task[] {
  return reply.split("\n").map((l) => l.match(/^\s*(?:[-*•]|\d+[.)])\s+(?:\[[ xX]?\]\s*)?(.+)$/)?.[1]).filter(Boolean)
    .map((t) => ({ text: t!.replace(/\*\*/g, "").trim().slice(0, 300), done: false })).slice(0, 50);
}
