#!/usr/bin/env bash
# Point the production container at a staged release with health checks and automatic rollback.
#
# The container bind-mounts the release tree (see docs/public-deployment.md), so switching releases
# means recreating it with the same image, environment and mounts but new sources. This script reads
# the live container's configuration, recreates it against the new release, verifies the app and the
# landing media, and restores the previous container if anything fails.
#
# Usage: scripts/cutover-release.sh /home/admin/ai-sail-flow/releases/<rev> [SSH_HOST]
#        DRY_RUN=1 scripts/cutover-release.sh ...   # print the docker create command only
set -euo pipefail

if (( $# < 1 || $# > 2 )); then
  printf 'Usage: %s RELEASE_DIR [SSH_HOST]\n' "$0" >&2
  exit 2
fi

release=$1
host=${2:-ai-sail-flow-prod}
dry_run=${DRY_RUN:-0}
if [[ ! $release =~ ^/home/admin/[[:alnum:]_./-]+$ ]]; then
  echo 'Expected an absolute release path under /home/admin without spaces.' >&2
  exit 2
fi

ssh_command=(ssh -o BatchMode=yes -o ConnectTimeout=8 -o ServerAliveInterval=15 -o ServerAliveCountMax=3)
"${ssh_command[@]}" "$host" bash -s -- "$release" "$dry_run" <<'REMOTE'
set -euo pipefail
release=$1
dry_run=$2
name=ai-sail-flow
next=ai-sail-flow-next
previous=ai-sail-flow-prev

[[ -s $release/app/dist/index.html ]] || { echo "Release has no dist: $release" >&2; exit 1; }
[[ -s $release/app/server/.dist/index.mjs ]] || { echo "Release has no server bundle: $release" >&2; exit 1; }

env_file=$(mktemp)
chmod 600 "$env_file"
trap 'rm -f "$env_file"' EXIT
docker inspect "$name" --format '{{range .Config.Env}}{{println .}}{{end}}' > "$env_file"

mapfile -t create_args < <(python3 - "$release" "$env_file" <<'PY'
import json, subprocess, sys

release, env_file = sys.argv[1], sys.argv[2]
inspect = json.loads(subprocess.check_output(['docker', 'inspect', 'ai-sail-flow']))[0]
args = [
    '--name', 'ai-sail-flow-next',
    '--restart', inspect['HostConfig']['RestartPolicy']['Name'] or 'no',
    '--user', inspect['Config']['User'],
    '--workdir', inspect['Config']['WorkingDir'],
    '--env-file', env_file,
    '--label', f'com.ai-sail-flow.release-dir={release}',
]
for binding, ports in (inspect['HostConfig'].get('PortBindings') or {}).items():
    container_port = binding.split('/')[0]
    for port in ports:
        args += ['-p', f"{port.get('HostIp') or '127.0.0.1'}:{port['HostPort']}:{container_port}"]
for mount in inspect['Mounts']:
    source = mount['Source']
    if '/releases/' in source:
        source = f"{release}/app/{source.split('/app/', 1)[1]}"
    spec = f"type=bind,src={source},dst={mount['Destination']}"
    if not mount['RW']:
        spec += ',readonly'
    args += ['--mount', spec]
args.append(inspect['Config']['Image'])
args += inspect['Config']['Entrypoint'] or []
args += inspect['Config']['Cmd'] or []
print('\n'.join(args))
PY
)

echo "planned: docker create $(printf '%s ' "${create_args[@]}" | sed 's/--env-file [^ ]*/--env-file <env>/')"
if [ "$dry_run" = 1 ]; then
  echo 'DRY_RUN: nothing changed.'
  exit 0
fi

docker rm -f "$next" >/dev/null 2>&1 || true
docker create "${create_args[@]}" >/dev/null

rollback() {
  docker rm -f "$name" >/dev/null 2>&1 || true
  docker rename "$previous" "$name"
  docker start "$name" >/dev/null
  printf 'ROLLED_BACK: %s runs the previous release again\n' "$name"
}

docker stop -t 20 "$name" >/dev/null
docker rm -f "$previous" >/dev/null 2>&1 || true
docker rename "$name" "$previous"
docker rename "$next" "$name"

if ! docker start "$name" >/dev/null; then
  rollback
  exit 1
fi

status=000
for _ in $(seq 1 40); do
  status=$(curl -s -o /tmp/ai-sail-flow-status.json -w '%{http_code}' -H 'Host: lululib.cn' \
    http://127.0.0.1:4317/api/status || true)
  [ "$status" = 200 ] && break
  sleep 1
done

media=$(curl -s -o /dev/null -w '%{http_code}:%{size_download}' \
  http://127.0.0.1:4317/assets/landing/v2/use-beauty.webp || true)
media_bytes=${media#*:}

if [ "$status" != 200 ] || [ "${media%%:*}" != 200 ] || [ "$media_bytes" -lt 1000 ]; then
  echo "Health check failed: /api/status=$status landing=$media" >&2
  docker logs --tail 20 "$name" >&2 || true
  rollback
  exit 1
fi

printf 'SWITCHED: %s -> %s (/api/status 200, landing media %s bytes)\n' "$name" "$release" "$media_bytes"
printf 'Previous container is kept stopped as %s; remove it with: docker rm -f %s\n' "$previous" "$previous"
REMOTE
