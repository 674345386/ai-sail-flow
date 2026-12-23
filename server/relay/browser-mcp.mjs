// Codex launches this MCP server over stdio. The task capability only reaches
// the loopback broker. No browser credentials, selectors or scripts pass through.
import { createInterface } from "node:readline";

const text = { type: "string", minLength: 1, maxLength: 2000 };
const object = (properties, required = []) => ({
  type: "object",
  properties,
  required,
  additionalProperties: false,
});
const tools = [
  {
    name: "browser_plan",
    description: "Propose the user-facing plan BEFORE using the browser. Wait for approval.",
    inputSchema: object(
      {
        steps: { type: "array", minItems: 1, maxItems: 8, items: { ...text, maxLength: 240 } },
      },
      ["steps"],
    ),
  },
  {
    name: "browser_observe",
    description:
      "Get the latest approved page, text, browser state and interactive items. Use fresh IDs for controls.",
    inputSchema: object({}),
  },
  {
    name: "browser_act",
    description:
      "Execute ONE operation. Use ref for controls (e.g. e2), value for fill/select, checked for check, text for find, direction for scroll, target for switch and url for open.",
    inputSchema: object(
      {
        op: {
          type: "string",
          enum: [
            "click",
            "fill",
            "select",
            "check",
            "enter",
            "find",
            "scroll",
            "tabs",
            "open",
            "switch",
            "back",
            "forward",
            "reload",
            "close",
          ],
        },
        ref: { type: "string", pattern: "^e[0-9]+$" },
        value: text,
        checked: { type: "boolean" },
        text,
        direction: { type: "string", enum: ["up", "down", "top", "bottom"] },
        target: text,
        url: text,
      },
      ["op"],
    ),
  },
];
const input = createInterface({ input: process.stdin, crlfDelay: Infinity });
async function dispatch(method, params) {
  if (method === "initialize")
    return {
      protocolVersion: "2025-06-18",
      capabilities: { tools: {} },
      serverInfo: { name: "relay", version: "2.0.0" },
    };
  if (method === "tools/list") return { tools };
  if (method !== "tools/call" || !tools.some((tool) => tool.name === params?.name))
    throw Error("Unknown tool");
  const res = await fetch(process.env.RELAY_INTERNAL_URL, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(155000),
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + process.env.RELAY_CAPABILITY,
    },
    body: JSON.stringify({ tool: params.name, args: params.arguments || {} }),
  });
  if (!res.ok) throw Error("Task unavailable");
  const result = await res.json();
  return { isError: !result.ok, content: [{ type: "text", text: JSON.stringify(result.result) }] };
}
for await (const line of input) {
  let msg;
  try {
    msg = JSON.parse(line);
  } catch {
    continue;
  }
  if (msg.id == null) continue;
  const response = { jsonrpc: "2.0", id: msg.id };
  try {
    response.result = await dispatch(msg.method, msg.params);
  } catch {
    response.error = {
      code: -32603,
      message: "Browser bridge unavailable. Stop and report incomplete.",
    };
  }
  process.stdout.write(JSON.stringify(response) + "\n");
}
