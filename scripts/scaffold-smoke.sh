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
# SCAFFOLD_TEMPLATES (space-separated, default "basic advanced store minimal")
# limits the templates; the e2e and Lighthouse scaffold legs pass "basic".
# Leaves wp-env running in <work-dir>/sites with the last theme booted active;
# stop it with `npx wp-env stop` there.
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
work="${1:-$(mktemp -d "${TMPDIR:-/tmp}/stratawp-scaffold.XXXXXX")}"
read -r -a templates <<< "${SCAFFOLD_TEMPLATES:-basic advanced store minimal}"
wp_env="$repo_root/node_modules/.bin/wp-env"
port="${WP_ENV_PORT:-8888}"
# One block per `stratawp block:new` variant, added to scaffold-basic before its
# build, so the build and the boot below cover every variant: "<slug> <flags>".
block_variants=(
  "variant-ts"
  "variant-js --js"
  "variant-static --static"
  "variant-static-js --static --js"
  "variant-view --view-script"
  "variant-view-js --view-script --js"
  "variant-interactive --interactive"
  "variant-interactive-js --interactive --js"
)

mkdir -p "$work/pack" "$work/sites"
# Pack every workspace package, not just the CLI. On a release PR the CLI and
# the themes it scaffolds depend on versions that are not on npm yet (for
# example @stratawp/sync@^1.0.0), so they must resolve to these tarballs.
echo "::group::Pack the workspace packages (work dir: $work)"
rm -f "$work"/pack/*.tgz
for pkg in "$repo_root"/packages/*/; do
  [ -f "$pkg/package.json" ] || continue
  if node -e 'process.exit(require(process.argv[1]).private ? 0 : 1)' "$pkg/package.json"; then continue; fi
  (cd "$pkg" && pnpm pack --pack-destination "$work/pack" >/dev/null)
done
ls "$work/pack"
echo "::endgroup::"

# name<TAB>absolute tarball path, for every packed package.
pack_index="$work/pack/index.tsv"
for tgz in "$work"/pack/*.tgz; do
  name="$(tar -xzOf "$tgz" package/package.json | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).name))')"
  printf '%s\t%s\n' "$name" "$tgz"
done > "$pack_index"

echo "::group::Install the CLI tarball outside the monorepo"
cd "$work/sites"
[ -f package.json ] || npm init -y >/dev/null
# Name every tarball the CLI can pull in, so npm satisfies its @stratawp/*
# dependencies from them instead of the registry.
npm install --no-audit --no-fund $(grep -v -e '^create-stratawp' -e '^@stratawp/mcp' "$pack_index" | cut -f2)
echo "::endgroup::"

# Point a scaffolded theme's @stratawp/* dependencies at the packed tarballs.
use_local_packages() {
  {
    echo "# Added by scaffold-smoke.sh: use this checkout's packages, not npm."
    echo "overrides:"
    while IFS=$'\t' read -r name tgz; do
      printf "  '%s': 'file:%s'\n" "$name" "$tgz"
    done < "$pack_index"
  } >> "$1/pnpm-workspace.yaml"
}

for t in "${templates[@]}"; do
  slug="scaffold-$t"
  echo "::group::Scaffold $slug"
  rm -rf "$slug"
  ./node_modules/.bin/create-stratawp --yes --template "$t" --slug "$slug" --name "Scaffold $t" --author "StrataWP CI" --skip-install
  # The theme must ship a .gitignore that keeps secrets and database dumps out of git.
  for f in .env .stratawp-sync.json .stratawp-snapshots/x.sql.gz; do
    if ! (cd "$slug" && git -c init.defaultBranch=main init -q 2>/dev/null; git check-ignore -q "$f"); then
      echo "::error::$slug: .gitignore does not ignore $f"; exit 1
    fi
  done
  rm -rf "$slug/.git"
  use_local_packages "$slug"
  (cd "$slug" && pnpm install)
  if [ -f "$slug/composer.json" ]; then
    # composer install replaces the vendored core with the stratawp/core
    # release composer.json requires (from the stratawp-core mirror until
    # Packagist serves it), so the boot below runs on Composer's copy.
    (cd "$slug" && composer validate --no-check-publish)
    if ! (cd "$slug" && composer install --no-interaction --no-progress 2>&1 | tee "$work/composer-$t.log"; exit "${PIPESTATUS[0]}"); then
      if ! grep -q 'stratawp/core.*does not match the constraint' "$work/composer-$t.log"; then exit 1; fi
      # A release PR bumps the core constraint before the stratawp-core mirror
      # is tagged, so the mirror can't satisfy it yet. Install this checkout's
      # core instead, at the CLI's version (core and the CLI share a version).
      core_version="$(node -p 'require(process.argv[1]).version' "$repo_root/packages/cli/package.json")"
      echo "::warning::stratawp-core mirror has no release matching the scaffold's constraint; using packages/core as $core_version"
      (cd "$slug" && composer config repositories.0 "{\"type\": \"path\", \"url\": \"$repo_root/packages/core\", \"options\": {\"symlink\": false, \"versions\": {\"stratawp/core\": \"$core_version\"}}}" \
        && composer install --no-interaction --no-progress)
    fi
    if grep -q '"stratawp/core"' "$slug/composer.json"; then
      (cd "$slug" && composer show stratawp/core)
    fi
  fi
  if [ "$t" = basic ]; then
    for variant in "${block_variants[@]}"; do
      read -r block_slug flags <<< "$variant"
      # shellcheck disable=SC2086 # flags is a list of options
      (cd "$slug" && node "$repo_root/packages/cli/dist/index.js" block:new "$block_slug" $flags)
    done
  fi
  (cd "$slug" && pnpm build 2>&1 | tee "$work/build-$t.log"; exit "${PIPESTATUS[0]}")
  # A scaffold must come with its design system set up (minimal defaults to UnoCSS).
  if grep -q 'design-system:setup' "$work/build-$t.log"; then
    echo "::error::$slug: the build asks for stratawp design-system:setup"; exit 1
  fi
  echo "::endgroup::"
done

# The production bundle of a Composer-installed theme loads core without
# Composer (vendor/autoload.php is never bundled), so booting it checks the
# Composer-free fallback, and that bundle writes core's autoloader when the
# installed release has none.
themes=()
for t in "${templates[@]}"; do themes+=("scaffold-$t"); done

if [[ " ${templates[*]} " == *" basic "* ]]; then
  echo "::group::Bundle scaffold-basic"
  # Run bundle from the workspace build: the packed CLI's `stratawp` entry
  # imports @stratawp/sync from npm, which can lag the workspace between releases.
  (cd scaffold-basic && node "$repo_root/packages/cli/dist/index.js" bundle --no-build --out "$work/bundle")
  rm -rf scaffold-basic-bundled
  cp -R "$work/bundle/scaffold-basic" scaffold-basic-bundled
  test -f scaffold-basic-bundled/vendor/stratawp/core/autoload.php
  test ! -e scaffold-basic-bundled/vendor/autoload.php
  echo "::endgroup::"
  themes+=(scaffold-basic-bundled)
fi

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
  if [ "$slug" = scaffold-basic ]; then
    names=""
    for variant in "${block_variants[@]}"; do names+="'scaffold-basic/${variant%% *}',"; done
    output="$("$wp_env" run cli wp eval "\$missing = array_filter( array( $names ), function ( \$name ) { return ! WP_Block_Type_Registry::get_instance()->is_registered( \$name ); } ); echo PHP_EOL . 'STRATAWP_BLOCKS' . '_MISSING=' . implode( ',', \$missing ) . PHP_EOL;" 2>&1)"
    # wp-env echoes the command, so the marker is split above and anchored here.
    missing="$(printf '%s\n' "$output" | grep -oE '^STRATAWP_BLOCKS_MISSING=[a-z0-9/,-]*$' | head -1)"
    if [ "$missing" != STRATAWP_BLOCKS_MISSING= ]; then
      echo "::error::$slug: block:new variants not registered: ${missing#STRATAWP_BLOCKS_MISSING=}"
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
