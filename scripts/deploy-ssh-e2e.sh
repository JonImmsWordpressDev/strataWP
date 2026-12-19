#!/usr/bin/env bash
# End-to-end test of `stratawp deploy` and `stratawp rollback` against a real
# OpenSSH server. The unit tests mock the SSH and SFTP clients, so state and
# file-transfer defects (orphan deletion, the deploy baseline, rsync flags,
# backups) are invisible to them.
#
# Starts an unprivileged sshd on 127.0.0.1 with a generated host key that is
# pinned in a known_hosts file (hostKeyChecking "yes"), scaffolds a basic theme
# with this checkout's create-stratawp, then runs deploy, deploy, rollback and
# deploy again over SSH and rsync, checking the files on the "server" (a folder
# under the work dir) after each step.
#
# Needs sshd, ssh, ssh-keygen and rsync, and the CLI built (`pnpm --filter
# "@stratawp/cli..." build`). Usage: scripts/deploy-ssh-e2e.sh [work-dir]
set -euo pipefail

repo_root="$(cd "$(dirname "$0")/.." && pwd)"
cli="$repo_root/packages/cli/dist/index.js"
create="$repo_root/packages/cli/dist/create.js"
work="${1:-$(mktemp -d "${TMPDIR:-/tmp}/stratawp-deploy-ssh.XXXXXX")}"
work="$(mkdir -p "$work" && cd "$work" && pwd)"
port="${STRATAWP_E2E_SSH_PORT:-2222}"
user="$(id -un)"
slug=deploy-e2e

for tool in ssh ssh-keygen rsync; do
  command -v "$tool" >/dev/null || { echo "::error::$tool is not installed"; exit 1; }
done
sshd_bin="$(command -v sshd || echo /usr/sbin/sshd)"
[ -x "$sshd_bin" ] || { echo "::error::sshd is not installed (apt-get install openssh-server)"; exit 1; }
[ -f "$cli" ] && [ -f "$create" ] || { echo "::error::build the CLI first: pnpm --filter \"@stratawp/cli...\" build"; exit 1; }

fail() { echo "::error::$*"; exit 1; }
step() { echo; echo "== $*"; }

server_themes="$work/server/wp-content/themes"
remote="$server_themes/$slug"
backups="$work/server-backups"
theme="$work/$slug"
ssh_dir="$work/ssh"
rm -rf "$work/server" "$backups" "$theme" "$ssh_dir" "$work/home"
mkdir -p "$server_themes" "$ssh_dir" "$work/home"

# ---- SSH server --------------------------------------------------------------
ssh-keygen -q -t ed25519 -N '' -f "$ssh_dir/host_key"
ssh-keygen -q -t ed25519 -N '' -f "$ssh_dir/client_key"
cp "$ssh_dir/client_key.pub" "$ssh_dir/authorized_keys"
chmod 600 "$ssh_dir/authorized_keys"
echo "[127.0.0.1]:$port $(cut -d' ' -f1-2 "$ssh_dir/host_key.pub")" > "$ssh_dir/known_hosts"

cat > "$ssh_dir/sshd_config" <<EOF
ListenAddress 127.0.0.1
Port $port
HostKey $ssh_dir/host_key
PidFile $ssh_dir/sshd.pid
AuthorizedKeysFile $ssh_dir/authorized_keys
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
PermitRootLogin prohibit-password
AllowUsers $user
StrictModes no
UsePAM no
Subsystem sftp internal-sftp
EOF

# Run as root (local containers), sshd needs its privilege separation directory.
[ "$(id -u)" = 0 ] && mkdir -p /run/sshd
"$sshd_bin" -D -e -f "$ssh_dir/sshd_config" 2>"$ssh_dir/sshd.log" &
sshd_pid=$!
trap 'kill "$sshd_pid" 2>/dev/null || true' EXIT

for _ in $(seq 1 50); do
  if ssh -p "$port" -i "$ssh_dir/client_key" -o BatchMode=yes -o StrictHostKeyChecking=yes \
    -o UserKnownHostsFile="$ssh_dir/known_hosts" "$user@127.0.0.1" true 2>/dev/null; then
    break
  fi
  kill -0 "$sshd_pid" 2>/dev/null || { cat "$ssh_dir/sshd.log"; fail "sshd did not start"; }
  sleep 0.2
done
ssh -p "$port" -i "$ssh_dir/client_key" -o BatchMode=yes -o StrictHostKeyChecking=yes \
  -o UserKnownHostsFile="$ssh_dir/known_hosts" "$user@127.0.0.1" true \
  || { cat "$ssh_dir/sshd.log"; fail "cannot log in to the test sshd"; }

# ---- Theme and deploy config -------------------------------------------------
step "Scaffold $slug"
(cd "$work" && node "$create" --yes --template basic --slug "$slug" --name "Deploy E2E" \
  --author "StrataWP CI" --skip-install >/dev/null)
[ -f "$theme/style.css" ] || fail "scaffold did not write $theme/style.css"
# A file that the second deploy must delete from the server.
echo '<!-- wp:paragraph --><p>orphan</p><!-- /wp:paragraph -->' > "$theme/templates/e2e-orphan.html"

cat > "$theme/.stratawp-deploy.json" <<EOF
{
  "environments": {
    "e2e": {
      "type": "ssh",
      "host": "127.0.0.1",
      "port": $port,
      "username": "$user",
      "privateKey": "$ssh_dir/client_key",
      "knownHostsPath": "$ssh_dir/known_hosts",
      "hostKeyChecking": "yes",
      "remotePath": "$remote",
      "buildBefore": false,
      "deleteRemoved": true,
      "backup": { "enabled": true, "keepLast": 5 },
      "backupPath": "$backups",
      "rsync": { "enabled": true },
      "postDeploy": { "clearCache": false, "resetOpcache": false }
    }
  }
}
EOF

# The CLI keeps deploy records and snapshots under HOME; keep them in the work dir.
stratawp() { (cd "$theme" && HOME="$work/home" node "$cli" "$@" </dev/null); }

# Files deploy must send: what `find` sees under the deployed folders, plus root files.
deployed_set() {
  (cd "$1" && find style.css theme.json functions.php index.php screenshot.png templates parts patterns inc assets styles -type f 2>/dev/null | LC_ALL=C sort)
}

# The server copy of the theme must equal the local one for every deployable file.
assert_matches_local() {
  local label="$1" f
  diff <(deployed_set "$theme") <(deployed_set "$remote") \
    || fail "$label: the server's file list differs from the theme's (< local, > server)"
  while IFS= read -r f; do
    cmp -s "$theme/$f" "$remote/$f" || fail "$label: $f differs on the server"
  done < <(deployed_set "$theme")
}

assert_not_on_server() {
  local f
  for f in .stratawp-deploy.json package.json src node_modules README.md; do
    [ ! -e "$remote/$f" ] || fail "$1: $f was uploaded, but it must never be deployed"
  done
}

backup_count() { find "$backups" -mindepth 1 -maxdepth 1 -type d -name 'backup-*' 2>/dev/null | wc -l | tr -d ' '; }

# ---- 1. First deploy ---------------------------------------------------------
step "Deploy 1: every file"
stratawp deploy e2e --force --no-build
[ -f "$remote/templates/e2e-orphan.html" ] || fail "deploy 1: templates/e2e-orphan.html is not on the server"
assert_matches_local "deploy 1"
assert_not_on_server "deploy 1"
# The theme folder did not exist on the server yet, so there was nothing to back up.
[ "$(backup_count)" = 0 ] || fail "deploy 1: expected no backup in $backups, found $(backup_count)"
deploy1_style="$work/style-deploy1.css"
cp "$theme/style.css" "$deploy1_style"

# ---- 2. Incremental deploy: changed, added and deleted files -----------------
step "Deploy 2: change style.css, add a template, delete the orphan"
printf '\n/* deploy-e2e change */\n' >> "$theme/style.css"
echo '<!-- wp:paragraph --><p>added</p><!-- /wp:paragraph -->' > "$theme/templates/e2e-added.html"
rm "$theme/templates/e2e-orphan.html"
stratawp deploy e2e --force --no-build
[ ! -e "$remote/templates/e2e-orphan.html" ] || fail "deploy 2: the locally deleted templates/e2e-orphan.html is still on the server"
[ -f "$remote/templates/e2e-added.html" ] || fail "deploy 2: templates/e2e-added.html was not uploaded"
assert_matches_local "deploy 2"
[ "$(backup_count)" = 1 ] || fail "deploy 2: expected 1 backup, found $(backup_count)"
latest_backup="$(find "$backups" -mindepth 1 -maxdepth 1 -type d -name 'backup-*' | LC_ALL=C sort | tail -1)"
[ -f "$latest_backup/templates/e2e-orphan.html" ] || fail "deploy 2: the backup taken before it lacks templates/e2e-orphan.html"
cmp -s "$latest_backup/style.css" "$deploy1_style" || fail "deploy 2: the backup's style.css is not the one deploy 1 uploaded"

# ---- 3. Rollback to the backup taken before deploy 2 -------------------------
step "Rollback to backup 1 (taken before deploy 2)"
stratawp rollback e2e 1 --force
cmp -s "$remote/style.css" "$deploy1_style" || fail "rollback: style.css was not restored"
[ -f "$remote/templates/e2e-orphan.html" ] || fail "rollback: templates/e2e-orphan.html was not restored"
[ ! -e "$remote/templates/e2e-added.html" ] || fail "rollback: templates/e2e-added.html is still on the server"
compgen -G "$backups/backup-*-before-rollback" >/dev/null \
  || fail "rollback: the replaced theme was not kept as backup-<timestamp>-before-rollback"
[ -f "$(compgen -G "$backups/backup-*-before-rollback" | head -1)/templates/e2e-added.html" ] \
  || fail "rollback: the kept before-rollback copy is not the theme deploy 2 uploaded"
if compgen -G "$work/home/.stratawp/deployments/e2e--*.json" >/dev/null; then
  fail "rollback: the deploy record was not reset"
fi

# ---- 4. Deploy after the rollback: every file goes up again -------------------
step "Deploy 3: after the rollback"
stratawp deploy e2e --force --no-build
[ -f "$remote/templates/e2e-added.html" ] || fail "deploy 3: templates/e2e-added.html was not uploaded again"
cmp -s "$remote/style.css" "$theme/style.css" || fail "deploy 3: style.css on the server is still the rolled-back one"
# The rollback reset the deploy record, and orphans are deleted only from the
# record's paths, so the file the rollback brought back stays (documented).
[ -f "$remote/templates/e2e-orphan.html" ] || fail "deploy 3: templates/e2e-orphan.html was removed; update this test and the docs if that is now intended"
rm "$remote/templates/e2e-orphan.html"
assert_matches_local "deploy 3"
assert_not_on_server "deploy 3"

echo
echo "SSH deploy e2e passed ($work)"
