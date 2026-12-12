# Public deployment on Tencent Lighthouse

The public configuration runs the existing Express API behind Caddy. Caddy terminates HTTPS; the application binds only to `127.0.0.1:4317`. Supabase verifies the account for every private API and media session. Projects, chats, task outputs and media are stored under `data/accounts/<Supabase user ID>/`. Server model and storage connections are managed by the operator.

## Before deployment

- Use an Ubuntu Server LTS image. The current Lighthouse instance is Ubuntu Server 26.04 LTS.
- The current Alibaba Cloud US-West instance is reachable at `47.254.32.230`. Point the DNS A records for `lululib.cn` and `www.lululib.cn` to this address; Caddy obtains HTTPS certificates once DNS resolves and ports 80/443 are reachable.
- Allow inbound TCP ports 80 and 443 in Lighthouse firewall. Keep SSH (22) restricted to trusted source IPs where possible. Do not open port 4317.
- A 2 GB instance can run the service, but builds and FFmpeg work will have less headroom; 4 GB RAM is preferable. The configured app accepts up to 250 MB videos. A 3 Mbps uplink makes large media uploads slow.
- The instance's local `data/` directory is the production workspace. Do not copy development data into it unless you explicitly intend to publish those project files to this server.

## Configure and start

Copy `.env.production.example` to `.env.production` on the server and set the Supabase URL and publishable key. Add any model API keys as server-side values; never use a `VITE_` prefix for private keys. Protect this file with owner-only permissions.

For the creative Agent, the image includes Codex CLI. Set `SOP_AGENT_ENABLED=true`, `SOP_AGENT_CODEX_HOME=/app/data/agent-codex`, `SOP_AGENT_PROVIDER=deepseek`, `SOP_AGENT_MODEL=deepseek-flash`, and `DEEPSEEK_API_KEY` in the server's private runtime environment. `deepseek-flash` serves DeepSeek-V4.1-Flash-1017. All signed-in users share this server-managed key and its billing account. Keep the environment file at mode `600`; never put the key in the image, source control, or browser settings. After changing a key in an environment file, recreate the application container with that file so the updated value is loaded.

Set `PUBLIC_DOMAIN=lululib.cn` and `SOP_ALLOWED_HOSTS=lululib.cn,www.lululib.cn`. Install Node.js, npm, FFmpeg, and Caddy. Caddy installation options are in its [official Debian/Ubuntu instructions](https://caddyserver.com/docs/install). Caddy obtains and renews a certificate automatically after the hostname resolves to the instance and ports 80/443 are reachable.

Install application dependencies and build the frontend with the production Supabase settings available to Vite. Then install the two systemd units:

```sh
mkdir -p data
npm ci --include=dev
npm run build:prod
sudo install -m 0644 Caddyfile /etc/caddy/Caddyfile
sudo mkdir -p /etc/systemd/system/caddy.service.d
printf '[Service]\nEnvironmentFile=/opt/ai-sail-flow/.env.production\n' | sudo tee /etc/systemd/system/caddy.service.d/override.conf
sudo install -m 0644 ai-sail-flow.service /etc/systemd/system/ai-sail-flow.service
sudo systemctl daemon-reload
sudo systemctl enable --now ai-sail-flow caddy
```

Check `systemctl status ai-sail-flow caddy` and `journalctl -u ai-sail-flow -n 100 --no-pager` if the service does not become ready.

## Supabase redirect URL

In Supabase Authentication URL configuration, add the exact production redirect `https://lululib.cn/auth/callback` to the allowed redirect URLs and set the production site URL to `https://lululib.cn`. If a permitted temporary preview is used, allow its matching `/auth/callback` URL as well. Email OTP sign-in uses the existing Supabase project. Enable email signups if new visitors should create accounts.

## Update and backup

Replace the application source with the new release, rerun `npm ci --include=dev` and `npm run build:prod`, then restart `ai-sail-flow`. Caddy stores certificates under `/var/lib/caddy`, and `data/` persists projects and uploaded media.

Any prebuilt `app/dist` that is staged or bind-mounted into the container must come from `npm run build:prod`. A plain `npm run build` leaves `VITE_REQUIRE_AUTH` unset, tree-shakes `POST /api/auth/session`, and the browser then never receives the `sop_media_session` cookie, so `/media/*` requests return 401. `scripts/verify-build.mjs` fails public builds when that marker is missing; `npm run verify:build` checks an existing `dist/` and `server/.dist/` before packaging.

Use `npm run dev` for local iteration. For the Alibaba ECS Docker deployment, build the release archive with `npm run build:prod && npm run release:package` (`-- --out <path>` to name it), then stage it with `bash scripts/stage-release.sh /path/to/release.tar.gz`. The archive contains `app/REVISION`, the prebuilt `app/dist` and `app/server/.dist`, and `SHA256SUMS`. It ships only the paths the container bind-mounts — `dist`, `public`, `server`, `shared`, `src`, `scripts`, `assets`, `package.json` — about 70 MB instead of the 670 MB produced by tarring the whole repository. The script reuses matching files from the deployed release, verifies the new tree on ECS, and prints the staging directory. Use that directory as the Docker build context with `--build-arg SOP_PREBUILT_DIST=true`. Keep staged `app/` trees immutable because releases can share hard links.

## Landing media

The landing pages use about 200 MB of demo stills and clips from `public/assets/landing`. Vite copies `publicDir` verbatim into `dist/`, so shipping that directory with the bundle put the same 200 MB in the release twice. The build now strips `dist/assets/landing` (see `vite.config.ts`) and the packaging step leaves `public/assets/landing` out of the archive.

The running server serves `/assets/landing/*` from `SOP_LANDING_MEDIA_DIR`, defaulting to `<SOP_DATA_DIR>/landing-media`, and falls back to `public/assets/landing` when that directory is missing (local `npm start`). Copy the media into the data directory once, outside the release tree, so it survives deploys:

```sh
mkdir -p /home/admin/ai-sail-flow/data/landing-media
cp -a /home/admin/ai-sail-flow/releases/<release>/app/public/assets/landing/. /home/admin/ai-sail-flow/data/landing-media/
```

Hard links (`cp -al`) are fine and avoid duplicating 200 MB. Keep the directory owned by the same uid the container runs as, and verify `/assets/landing/v2/use-beauty.webp` returns 200 after a release switch.

The image keeps `npm ci --include=dev` and the Codex CLI install in separate layers, so editing application source no longer triggers a 1.3 GB reinstall on the 2 vCPU host. It also installs `bubblewrap`, which Codex needs to spawn sandboxed commands; without it the creative agent logs `Codex could not find bubblewrap on PATH` and no agent session starts.


On an isolated candidate, verify `/api/status` and the served build. Verify data-backed settings such as the image generation configuration after the live container mounts production data.

When upgrading from a shared workspace, keep the existing `data/` and leave historical records in place until their owners are verified. The new server opens an independent workspace for each account. Apply `deploy/supabase/isolate-workspace-media.sql` on the Supabase database as part of the cutover. Current backups use `<user ID>/workspace-media/` and profile images keep `<user ID>/profile/`. The policy excludes old flat media paths from account access while retaining the objects for review. Existing signed URLs can remain valid until expiry. Use the configured bucket name in the SQL if the deployment overrides `ai-sail-flow-files`.

## US-West network pacing

The current Alibaba US-West host showed approximately 180–220 ms RTT and substantial retransmissions on the China access route. With CUBIC, HTTPS throughput collapsed and unrelated HTTP/2 streams waited together. The host supports BBR. Install the measured BBR + `fq` settings once on the Linux host:

```sh
sudo bash scripts/apply-network-tuning.sh
```

The script persists the kernel modules, TCP defaults, and the default interface's `fq` queue through a systemd unit. BBR takes effect for new TCP connections. Restart the Caddy container after installation when a brief proxy restart is acceptable, then verify a fresh browser connection. This improves loss recovery; it cannot remove cross-Pacific latency or guarantee a particular ISP route.

To restore this host's previous `cubic` + `fq_codel` settings:

```sh
sudo /usr/local/sbin/ai-sail-flow-network-tuning --rollback
```

Restart Caddy again so new connections use the restored TCP algorithm. Application releases and persistent media data are independent of these host settings.

## Deployment environment variables

The production environment requires `PUBLIC_DOMAIN`, `SOP_ALLOWED_HOSTS`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_PUBLISHABLE_KEY`. The systemd service enables `SOP_REQUIRE_AUTH=true`, binds the app to loopback on port 4317, and persists application files under `data/`.

The app's current local text-to-speech and subtitle composition implementation uses macOS `say` and Swift; those specific features are not available in the Ubuntu container. Video analysis, media upload, Supabase OTP login, the media library, Gemini/Veo calls, and FFmpeg-based video processing remain server-side features.
