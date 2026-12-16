#!/usr/bin/env bash
# Scaffold every template from a freshly packed @stratawp/cli tarball, outside
# the monorepo, then boot each theme in WordPress (wp-env).
#
# This is what a user gets from `npx create-stratawp`. The e2e jobs run against
# examples/, where Composer's path repository resolves inside the monorepo, so
# they cannot catch a scaffolded theme that fails to boot.
#
# Needs: pnpm, npm, composer, Docker. Build the workspace packages first
# (`pnpm build`). Usage: scripts/scaffold-smoke.sh [work-dir]
# Leaves wp-env running; stop it with `npx wp-env stop` in the work dir.
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
work="${1:-$(mktemp -d "${TMPDIR:-/tmp}/stratawp-scaffold.XXXXXX")}"
templates=(basic advanced store minimal)
wp_env="$repo_root/node_modules/.bin/wp-env"
port="${WP_ENV_PORT:-8888}"

mkdir -p "$work/pack" "$work/sites"
echo "::group::Pack @stratawp/cli (work dir: $work)"
(cd "$repo_root/packages/cli" && pnpm pack --pack-destination "$work/pack")
tarball="$(ls "$work"/pack/stratawp-cli-*.tgz)"
echo "::endgroup::"

echo "::group::Install the tarball outside the monorepo"
cd "$work/sites"
[ -f package.json ] || npm init -y >/dev/null
npm install --no-audit --no-fund "$tarball"
echo "::endgroup::"

for t in "${templates[@]}"; do
  slug="scaffold-$t"
  echo "::group::Scaffold $slug"
  rm -rf "$slug"
  ./node_modules/.bin/create-stratawp --yes --template "$t" --slug "$slug" --name "Scaffold $t" --author "StrataWP CI"
  if [ -f "$slug/composer.json" ]; then
    # composer install replaces the vendored core with the stratawp/core
    # release composer.json requires (from the stratawp-core mirror until
    # Packagist serves it), so the boot below runs on Composer's copy.
    (cd "$slug" && composer validate --no-check-publish && composer install --no-interaction --no-progress)
    if grep -q '"stratawp/core"' "$slug/composer.json"; then
      (cd "$slug" && composer show stratawp/core)
    fi
  fi
  (cd "$slug" && pnpm build)
  echo "::endgroup::"
done

# The production bundle of a Composer-installed theme loads core without
# Composer (vendor/autoload.php is never bundled), so booting it checks the
# Composer-free fallback, and that bundle writes core's autoloader when the
# installed release has none.
echo "::group::Bundle scaffold-basic"
# Run bundle from the workspace build: the packed CLI's `stratawp` entry
# imports @stratawp/sync from npm, which can lag the workspace between releases.
(cd scaffold-basic && node "$repo_root/packages/cli/dist/index.js" bundle --no-build --out "$work/bundle")
rm -rf scaffold-basic-bundled
cp -R "$work/bundle/scaffold-basic" scaffold-basic-bundled
test -f scaffold-basic-bundled/vendor/stratawp/core/autoload.php
test ! -e scaffold-basic-bundled/vendor/autoload.php
echo "::endgroup::"

themes=()
for t in "${templates[@]}"; do themes+=("scaffold-$t"); done
themes+=(scaffold-basic-bundled)

themes_json="$(printf '"./%s",' "${themes[@]}")"
cat > .wp-env.json <<JSON
{
  "themes": [${themes_json%,}],
  "port": $port,
  "testsPort": $((port + 1)),
  "config": { "WP_DEBUG": true, "WP_DEBUG_DISPLAY": true }
}
JSON

echo "::group::Start WordPress"
"$wp_env" start
echo "::endgroup::"

failed=0
for slug in "${themes[@]}"; do
  echo "::group::Boot $slug"
  # A fatal error in functions.php makes this or the next wp-cli call fail.
  if ! "$wp_env" run cli wp theme activate "$slug"; then
    echo "::error::$slug: theme activation failed"; failed=1; echo "::endgroup::"; continue
  fi
  if [ "$slug" != scaffold-minimal ]; then
    # wp-env prints its own "✔ Ran ..." status (which repeats the command) on the
    # same stream, so read a marker rather than the last line of output.
    output="$("$wp_env" run cli wp eval 'echo PHP_EOL . "STRATAWP_CORE=" . (class_exists("StrataWP\\Theme") ? "yes" : "no") . PHP_EOL;' 2>&1)"
    loaded="$(printf '%s\n' "$output" | grep -oE 'STRATAWP_CORE=(yes|no)' | head -1)"
    if [ "$loaded" != STRATAWP_CORE=yes ]; then
      echo "::error::$slug: StrataWP\\Theme is not loaded"
      printf '%s\n' "$output"
      failed=1
    fi
  fi
  body="$(mktemp)"
  status="$(curl -s -o "$body" -w '%{http_code}' "http://localhost:$port/")"
  if [ "$status" != 200 ] || grep -qiE 'Fatal error|critical error|Parse error|Warning</b>' "$body"; then
    echo "::error::$slug: home page returned $status"
    grep -iE -m5 'error|warning' "$body" || true
    failed=1
  else
    echo "$slug: home page 200, no PHP errors"
  fi
  rm -f "$body"
  echo "::endgroup::"
done

exit "$failed"
