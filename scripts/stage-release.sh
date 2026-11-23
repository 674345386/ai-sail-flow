#!/usr/bin/env bash
set -euo pipefail
umask 077

if (( $# < 1 || $# > 3 )); then
  printf 'Usage: %s ARCHIVE [SSH_HOST] [SERVER_PROJECT_DIR]\n' "$0" >&2
  exit 2
fi

archive=$1
host=${2:-ai-sail-flow-prod}
project=${3:-/home/admin/ai-sail-flow}
if [[ ! $host =~ ^[[:alnum:]][[:alnum:]_.@-]*$ || ! $project =~ ^/[[:alnum:]_./-]+$ ]]; then
  echo 'Expected an SSH host and an absolute project path without spaces.' >&2
  exit 2
fi

ssh_command=(ssh -o BatchMode=yes -o ConnectTimeout=8 -o ServerAliveInterval=15 -o ServerAliveCountMax=3)
rsync_shell=${ssh_command[*]}
local_stage=$(mktemp -d)
remote_stage=
cleanup() {
  rm -rf -- "$local_stage"
  if [[ -n $remote_stage ]]; then
    "${ssh_command[@]}" "$host" rm -rf -- "$remote_stage" || true
  fi
}
trap cleanup EXIT
trap 'exit 130' INT TERM

tar -xzf "$archive" -C "$local_stage"
revision=$(<"$local_stage/app/REVISION")
[[ $revision =~ ^[0-9a-f]{40}$ ]]
test -s "$local_stage/SHA256SUMS"
target="$project/releases/${revision:0:8}"

setup=$("${ssh_command[@]}" "$host" bash -s -- "$project" "$target" <<'REMOTE'
set -euo pipefail
project=$1
target=$2
if [[ -e $target ]]; then
  printf 'Release directory already exists: %s\n' "$target" >&2
  exit 1
fi
basis=$(python3 - "$project" <<'PY'
import json, sys
from pathlib import Path

project = Path(sys.argv[1])
try:
    release = Path(json.loads((project / 'CURRENT_RELEASE.json').read_text())['release_dir']).resolve()
except FileNotFoundError:
    pass
else:
    if release.parent == (project / 'releases').resolve() and (release / 'app').is_dir():
        print(release)
PY
)
printf '%s\n%s\n' "$basis" "$(mktemp -d "$target.incoming.XXXXXX")"
REMOTE
)
basis=${setup%$'\n'*}
incoming=${setup##*$'\n'}
[[ $incoming == "$target.incoming."* && $incoming =~ ^/[[:alnum:]_./-]+$ ]]
remote_stage=$incoming

if [[ -n $basis ]]; then
  rsync -rclp --stats --timeout=45 -e "$rsync_shell" --link-dest="$basis" \
    "$local_stage/app" "$local_stage/SHA256SUMS" "$host:$remote_stage/"
else
  rsync --stats --timeout=45 -e "$rsync_shell" "$archive" "$host:$remote_stage/release.tar.gz"
fi

"${ssh_command[@]}" "$host" bash -s -- "$remote_stage" "$target" "$revision" <<'REMOTE'
set -euo pipefail
umask 077
cd "$1"
if [[ -f release.tar.gz ]]; then
  tar --warning=no-unknown-keyword -xzf release.tar.gz
fi
test "$(cat app/REVISION)" = "$3"
sha256sum --check --quiet SHA256SUMS
mv -T --no-clobber -- "$1" "$2"
test ! -e "$1"
printf 'Staged and verified %s\n' "$2/app"
REMOTE
remote_stage=
