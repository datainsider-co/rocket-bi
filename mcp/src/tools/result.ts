import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';

/** A tool error the AI can read: the message says what went wrong and what to do next. */
export function toToolError(e: unknown): CallToolResult {
  const text = e instanceof Error ? e.message : String(e);
  return { isError: true, content: [{ type: 'text', text }] };
}

/** A tool result with text for any client and the same data as structured content. */
export function toolResult(text: string, structured: Record<string, unknown>): CallToolResult {
  return { content: [{ type: 'text', text }], structuredContent: structured };
}

/** Runs a tool body; any thrown error becomes a tool error instead of a protocol error. */
export async function guard(run: () => Promise<CallToolResult>): Promise<CallToolResult> {
  try {
    return await run();
  } catch (e) {
    return toToolError(e);
  }
}
