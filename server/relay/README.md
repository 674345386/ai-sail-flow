# Relay · AI Creative Lab 浏览器任务服务

与现有 SOP 进程分开运行。依赖同一份 SOP 工程的 agent-provider、Supabase 会话验证、邀请权限和已安装的 Node 依赖。Relay 不挂载创作工作区。每次请求创建临时 Codex App Server 和只读线程，通过专用 MCP 调用浏览器。扩展侧进行授权、目标校验及 DOM 操作。

## 本地开发

从 SOP 工程根目录启动。将下方 ID 替换为 Chrome 扩展管理页显示的值。

```sh
SOP_RELAY_LOCAL=true SOP_RELAY_EXTENSION_IDS=nngjcbmnhjgfpichilbcjlaohaoalade \
  node --env-file=.env --import tsx server/relay/main.ts
```

本地模式仅适合可信开发机。它要求关闭生产环境和 SOP 强制登录，校验 Host 与扩展来源，但同机程序也能构造 HTTP 请求。不要对其开启隧道或反向代理。启动时打印所选 provider、模型和授权模式。默认端口 4329 与原主站分离。

## 生产接入准备

1. 在具有 Node.js、tsx、Codex CLI 和 SOP 源码的服务环境中，以独立低权限进程运行 `node --import tsx server/relay/main.ts`。随代码发布 `browser-mcp.mjs` 与模型目录。复用已有 `SOP_AGENT_*` 配置和服务端模型密钥。使用支持 Responses API 的自定义 provider，例如已配置的 DeepSeek。该适配器不读取个人 Codex 登录态。
2. 设置 `NODE_ENV=production`、`SOP_REQUIRE_AUTH=true`、`SOP_RELAY_LOCAL=false`、`SOP_RELAY_EXTENSION_IDS=<正式扩展ID>`。多个 ID 用英文逗号分隔。提供主站的 Supabase URL、发布密钥和同一邀请权限配置。邀请码存储依赖 `SOP_DATA_DIR`。仅让服务接触必要文件。避免向日志写入正文、认证头或授权码。
3. 进程仅绑定回环地址。网关需能访问同一网络命名空间中的 `127.0.0.1:4329`。在 lululib.cn 的现有默认处理规则之前匹配下方路由，保留原 Host 和 Origin，允许 SSE 流式响应和客户端断开。不要将 `/internal/tool` 指向该服务。

```caddyfile
handle /api/relay/* {
    reverse_proxy 127.0.0.1:4329
}
```

4. 主站先完成现有登录。扩展调用 `chrome.identity.launchWebAuthFlow`，站点在用户同意后用 `sop_media_session` 验证 Supabase 账号及邀请权限。60 秒一次性授权码绑定扩展 ID 与 PKCE。扩展仅获得 Relay 令牌，有效期最多 1 小时且不超过站点令牌过期时间。断开连接会撤销该令牌并中断相关任务。主站退出登录后已有授权仍可能持续到令牌到期。

## 协议和运行边界

- `POST /api/relay/turns` 接收一条任务，返回 SSE。事件为 ready、progress、tool、done 或 error。工具按 browser_plan、browser_observe、browser_act 顺序处理。每次动作后，下一步需重新观察。计划批准和页面共享分别确认。
- `POST /api/relay/sessions/:id/tool-results` 按授权与 callId 匹配待处理调用。中止用同一会话下的 `interrupt`。内部 MCP 使用每轮随机令牌回调回环地址。停机、断开或超时后不重放动作。
- 当前为单进程内存版，每账号同时 1 轮，每小时最多 50 轮，每轮最多 8 分钟、36 次工具请求，进程最多 8 轮并发。令牌、配额、待处理调用均在内存中，重启即失效。未接入创作项目的账单、历史持久化和多副本状态共享。
- 本地以 Codex CLI 0.166.0 和回环模拟模型响应验证了浏览器工具往返。上线前仍需在正式域名验证账号回调、实际模型工具调用及中断流程。
