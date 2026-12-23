// Run alongside SOP so restarting the browser bridge never interrupts creative jobs.
// Only /api/relay/* is public. The MCP callback is loopback and capability-only.
import express, { type Request, type Response } from "express";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { createSessionVerifier } from "../session-verifier";
import { createInviteGate } from "../invite-gate";
import { dataDir, isWorkspaceAccountId, accountWorkspacesEnabled } from "../workspace-storage";
import { agentProvider, creativeAgentEnabled } from "../agent-provider";
import { planSchema, actionSchema, runBrowserTurn } from "./runtime";

const port = Number(process.env.SOP_RELAY_PORT || 4329);
const local =
  process.env.SOP_RELAY_LOCAL === "true" &&
  !accountWorkspacesEnabled &&
  process.env.NODE_ENV !== "production";
const host = "127.0.0.1:" + port;
const publicSite = "https://lululib.cn";
const extensionIds = new Set(
  (process.env.SOP_RELAY_EXTENSION_IDS || "")
    .split(",")
    .map((s) => s.trim())
    .filter((s) => /^[a-p]{32}$/.test(s)),
);
if (!extensionIds.size || (!local && !accountWorkspacesEnabled))
  throw Error(
    "Configure SOP_RELAY_EXTENSION_IDS and SOP_REQUIRE_AUTH. Local use requires explicit SOP_RELAY_LOCAL=true.",
  );
const auth = local
  ? null
  : createClient(
      process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "",
      process.env.SUPABASE_PUBLISHABLE_KEY || process.env.VITE_SUPABASE_PUBLISHABLE_KEY || "",
      { auth: { autoRefreshToken: false, persistSession: false } },
    );
const verifier = createSessionVerifier(async (token): Promise<string | false> => {
  if (!auth) return false;
  const { data, error } = await auth.auth.getUser(token);
  return !error && isWorkspaceAccountId(data.user?.id) ? data.user.id : false;
});
const gate = createInviteGate({ dataDir });
const app = express();
app.disable("x-powered-by");
const secret = () => randomBytes(32).toString("base64url");
const bearer = (r: Request) => /^Bearer ([A-Za-z0-9_-]+)$/.exec(r.get("authorization") || "")?.[1] || "";
const activeProvider = { provider: agentProvider.id, model: agentProvider.model };
type Grant = { id: string; account: string; expires: number };
const codes = new Map<string, Grant & { challenge: string; until: number }>();
const tokens = new Map<string, Grant>();
const authShape = z.object({
  id: z.string().regex(/^[a-p]{32}$/),
  state: z.string().regex(/^[a-zA-Z0-9_-]{32,100}$/),
  challenge: z.string().regex(/^[a-zA-Z0-9_-]{43}$/),
});
const ttl = 3600000;
const deadline = 8 * 60_000;
const maxRequests = 50;
const usage = new Map<string, { count: number; expires: number }>();
const planLimit = 36;

app.use((_req, res, next) => {
  res.set({
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Frame-Options": "DENY",
    "Content-Security-Policy":
      "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
  });
  next();
});
app.use(express.json({ limit: "192kb" }));
app.use(express.urlencoded({ extended: false, limit: "2kb" }));

// Explicit grant on the first-party site, then a short-lived code bound to the
// extension redirect and PKCE challenge. No site cookie is given to the extension.
app
  .route("/api/relay/authorize")
  .get((req, res) => {
    const parsed = authShape.safeParse(req.query);
    if (
      local ||
      req.get("host") !== "lululib.cn" ||
      !parsed.success ||
      !extensionIds.has(parsed.data.id)
    )
      return res.sendStatus(403);
    const { id, state, challenge } = parsed.data;
    res.type("html")
      .send(`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>Relay · AI Creative Lab</title>
    <body style="background:#111;color:#eee;font:16px/1.7 system-ui;max-width:440px;margin:14vh auto;padding:24px">
    <h2>连接 Relay 与 AI Creative Lab</h2><p>允许这个扩展使用你当前账号的模型额度。每次分享网页时都需要你在侧边栏确认。可随时在扩展内断开连接。</p>
    <p>请先在 Chrome 中<a style="color:#9fc4ff" href="/" target="_blank" rel="noopener">登录 AI Creative Lab</a>，然后回到这里继续。</p>
    <form method="post" action="/api/relay/authorize"><input type="hidden" name="id" value="${id}"><input type="hidden" name="state" value="${state}"><input type="hidden" name="challenge" value="${challenge}">
    <button style="background:#afd0ff;color:#141a34;padding:12px 24px;border:0;border-radius:40px;font-size:16px">同意并连接</button></form></body></html>`);
  })
  .post(async (req, res) => {
    const parsed = authShape.safeParse(req.body);
    if (
      local ||
      req.get("host") !== "lululib.cn" ||
      req.get("origin") !== publicSite ||
      !parsed.success ||
      !extensionIds.has(parsed.data.id)
    )
      return res.sendStatus(403);
    const { id, challenge, state } = parsed.data;
    const token = decodeURIComponent(
      /(?:^|;\s*)sop_media_session=([^;]+)/.exec(req.get("cookie") || "")?.[1] || "",
    );
    const account = await verifier.isAllowed(token);
    if (!account || !gate.isRequestAuthorized(req, account))
      return res.status(403).send("请先在 lululib.cn 登录有权限的账号，再回侧栏重新连接。");
    const expires = Math.min(
      Date.now() + ttl,
      Number(JSON.parse(Buffer.from(token.split(".")[1], "base64url").toString()).exp) * 1000,
    );
    if (!Number.isFinite(expires) || expires <= Date.now()) return res.sendStatus(401);
    const code = secret();
    codes.set(code, { id, account, challenge, until: Date.now() + 60_000, expires });
    res.redirect(303, `https://${id}.chromiumapp.org/relay?code=${code}&state=${state}`);
  });
app.use("/api/relay", (req, res, next) => {
  const origin = req.get("origin") || "";
  const id = /^chrome-extension:\/\/([a-p]{32})$/.exec(origin)?.[1];
  if (!id || !extensionIds.has(id) || req.get("host") !== (local ? host : "lululib.cn"))
    return res.sendStatus(403);
  res.set({
    "Access-Control-Allow-Origin": origin,
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    Vary: "Origin",
  });
  if (req.method === "OPTIONS") return res.sendStatus(204);
  res.locals.extensionId = id;
  next();
});
app.post("/api/relay/auth/exchange", (req, res) => {
  const id = res.locals.extensionId;
  let grant: Grant;
  if (local) grant = { account: "local", id, expires: Date.now() + ttl };
  else {
    const { code, verifier } = req.body || {};
    const row = codes.get(code);
    if (
      !row ||
      row.id !== id ||
      row.until <= Date.now() ||
      row.expires <= Date.now() ||
      typeof verifier !== "string" ||
      createHash("sha256").update(verifier).digest("base64url") !== row.challenge
    )
      return res.sendStatus(401);
    codes.delete(code);
    grant = { account: row.account, id, expires: row.expires };
  }
  if (tokens.size >= 5000) return res.sendStatus(429);
  const token = secret();
  tokens.set(token, grant);
  res.json({ ...activeProvider, token, expires: grant.expires });
});
app.use("/api/relay", (req, res, next) => {
  const grant = tokens.get(bearer(req));
  if (!grant || grant.id !== res.locals.extensionId || grant.expires <= Date.now())
    return res.sendStatus(401);
  res.locals.grant = grant;
  next();
});

type Result = { ok: boolean; result: unknown };
type Pending = { id: string; tool: string; finish: (data: Result) => void };
type Run = {
  grant: Grant;
  controller: AbortController;
  send: (event: Record<string, unknown>) => void;
  approved: boolean;
  seen: boolean;
  count: number;
  pending?: Pending;
};
const sessions = new Map<string, Run>();
const capabilities = new Map<string, Run>();
const expired = () => {
  const now = Date.now();
  for (const [k, g] of tokens) if (g.expires <= now) tokens.delete(k);
  for (const [k, g] of codes) if (g.until <= now) codes.delete(k);
  for (const [k, g] of usage) if (g.expires <= now) usage.delete(k);
  for (const run of sessions.values()) if (run.grant.expires <= now) run.controller.abort();
};
setInterval(expired, 30000).unref();
app.post("/api/relay/auth/logout", (req, res) => {
  tokens.delete(bearer(req));
  for (const run of sessions.values()) if (run.grant === res.locals.grant) run.controller.abort();
  res.sendStatus(204);
});
app.post("/api/relay/models", (_req, res) => res.json(activeProvider));
app.post("/api/relay/turns", async (req, res) => {
  const { grant } = res.locals as { grant: Grant };
  const task = z.string().trim().min(1).max(2400).safeParse(req.body?.task);
  if (!task.success) return res.sendStatus(400);
  if (!creativeAgentEnabled || !agentProvider.custom || !process.env[agentProvider.apiKeyEnv])
    return res.status(503).json({ error: "SOP 服务端模型未配置。" });
  if (sessions.size >= 8 || [...sessions.values()].some((r) => r.grant.account === grant.account))
    return res.status(409).json({ error: "已有任务运行中，请稍后再试。" });
  const window = usage.get(grant.account);
  const quota = window && window.expires > Date.now() ? window : { count: 0, expires: Date.now() + ttl };
  if (quota.count >= maxRequests) return res.sendStatus(429);
  quota.count++;
  usage.set(grant.account, quota);
  const id = randomUUID(),
    key = secret(),
    controller = new AbortController();
  res.set({
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    "X-Accel-Buffering": "no",
  });
  res.flushHeaders();
  const send = (event: Record<string, unknown>) => {
    if (!res.destroyed && !res.writableEnded) res.write("data: " + JSON.stringify(event) + "\n\n");
  };
  const run: Run = { grant, controller, send, approved: false, seen: false, count: 0 };
  sessions.set(id, run);
  capabilities.set(key, run);
  const heartbeat = setInterval(() => {
    if (!res.destroyed) res.write(": ping\n\n");
  }, 15000);
  const timer = setTimeout(() => controller.abort(), Math.min(deadline, grant.expires - Date.now()));
  res.on("close", () => controller.abort());
  send({ type: "ready", sessionId: id, ...activeProvider });
  try {
    const outcome = await runBrowserTurn(
      task.data,
      "http://" + host + "/internal/tool",
      key,
      controller.signal,
      send,
    );
    send({ type: "done", ...outcome });
  } catch (e) {
    send({
      type: "error",
      text: controller.signal.aborted
        ? "任务已停止或授权超时。"
        : e instanceof Error && /^(Codex|无法启动|模型|SOP)/.test(e.message)
          ? e.message
          : "本轮执行中断，请核对网页状态。",
    });
  } finally {
    clearInterval(heartbeat);
    clearTimeout(timer);
    run.pending?.finish({ ok: false, result: "Stopped" });
    sessions.delete(id);
    capabilities.delete(key);
    res.end();
  }
});
app.post("/api/relay/sessions/:id/interrupt", (req, res) => {
  const run = sessions.get(req.params.id);
  if (!run || run.grant !== res.locals.grant) return res.sendStatus(404);
  run.controller.abort();
  res.sendStatus(204);
});
app.post("/api/relay/sessions/:id/tool-results", (req, res) => {
  const run = sessions.get(req.params.id);
  if (!run || run.grant !== res.locals.grant) return res.sendStatus(404);
  const p = run.pending;
  if (
    !p ||
    run.controller.signal.aborted ||
    req.body?.callId !== p.id ||
    typeof req.body.ok !== "boolean"
  )
    return res.sendStatus(409);
  const { ok, result } = req.body;
  if (p.tool === "browser_plan") run.approved = ok && result?.approved === true;
  if (p.tool === "browser_observe") run.seen = ok;
  if (p.tool === "browser_act") run.seen = false;
  p.finish({ ok, result });
  res.sendStatus(204);
});
app.post("/internal/tool", async (req, res) => {
  const run = capabilities.get(bearer(req));
  if (req.get("host") !== host || req.get("origin") || !run || run.controller.signal.aborted)
    return res.sendStatus(403);
  const { tool, args } = req.body || {};
  if (run.pending || ++run.count > planLimit) return res.sendStatus(409);
  const invalid = (result: string) => res.json({ ok: false, result });
  if (tool !== "browser_plan" && !run.approved) return invalid("Call browser_plan first.");
  if (tool === "browser_plan" && run.approved) return invalid("Plan already approved.");
  if (tool === "browser_act" && !run.seen) return invalid("Observe the page first.");
  const schema =
    tool === "browser_act"
      ? actionSchema
      : tool === "browser_plan"
        ? planSchema
        : tool === "browser_observe"
          ? z.strictObject({})
          : null;
  const parsed = schema?.safeParse(args);
  if (!parsed?.success) return invalid("Unsupported browser action or arguments.");
  const callId = randomUUID();
  const response = await new Promise<Result>((resolve) => {
    const timer = setTimeout(() => run.controller.abort(), 150000);
    const aborted = () => finish({ ok: false, result: "Stopped" });
    const finish = (data: Result) => {
      clearTimeout(timer);
      run.controller.signal.removeEventListener("abort", aborted);
      run.pending = undefined;
      resolve(data);
    };
    run.controller.signal.addEventListener("abort", aborted, { once: true });
    run.pending = { id: callId, tool, finish };
    run.send({ type: "tool", callId, tool, args: parsed.data });
  });
  res.json(response);
});
app.use((_err: unknown, _req: Request, res: Response, _next: express.NextFunction) => {
  if (!res.headersSent) res.status(400).json({ error: "Relay 请求失败。" });
  else res.end();
});
app.listen(port, "127.0.0.1", () =>
  console.log(
    "Relay · 127.0.0.1:" +
      port +
      " · " +
      agentProvider.id +
      " · " +
      agentProvider.model +
      " · " +
      (local ? "local" : "SOP auth"),
  ),
);
