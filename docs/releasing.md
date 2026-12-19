# Releasing

A `v*` tag publishes the npm packages (`publish-npm.yml`) and the core mirror (`release-core.yml`), and a GitHub Release builds the theme zip (`release-theme.yml`). Go through this list before tagging.

## Checklist

1. **Changesets folded.** `.changeset/` holds no pending changeset (other than `config.json`) after `pnpm version-packages`, and the version bumps and changelogs it wrote are committed. `StrataWP\Theme::VERSION` equals the `@stratawp/cli` version (a test checks this).
2. **CI green on main.** CI, Scaffold from packed CLI, Core integration (WordPress) and Accessibility (axe) all passed on the commit you are about to tag. The publish workflow checks this itself and publishes nothing otherwise (see below), but look first: a red tag is a wasted tag.
3. **Trusted publishers valid.** Every public package lists this repo and `publish-npm.yml` as a trusted publisher on npmjs.com. A package that has never been published needs its entry added before the tag, or its publish fails.
4. **Smoke test on the packed CLI.** The Scaffold workflow runs `scripts/scaffold-smoke.sh` on main. When the release changes scaffolding, the templates or core, also run it locally (`pnpm build && scripts/scaffold-smoke.sh`, needs Docker) and check a scaffolded theme by hand.
5. **Release notes.** The changelogs from step 1 read well to a user, and the GitHub Release (for a theme release) has notes: `gh release create vX.Y.Z --title "vX.Y.Z" --generate-notes`, edited where needed.
6. **One release a day.** No more than one release in a day, unless it is a security fix. Fold other fixes into the next release.

Then tag and push: `git tag vX.Y.Z && git push origin vX.Y.Z`.

## The CI gate in `publish-npm.yml`

Before installing anything, the publish job runs `scripts/check-release-ci.mjs`. It reads the workflow runs for the commit being published from the GitHub Actions API and:

- continues when the newest run of each required workflow (CI, Scaffold, Core integration, Accessibility) succeeded;
- waits, checking once a minute for up to 90 minutes, while any of them is queued or running;
- stops the job, naming the workflow and its run, when one failed or was cancelled, or when one has no run on the commit after five minutes (for example a tag on a commit that was never on main).

To recover from a stopped publish, fix main or re-run the failed workflow, then re-run the publish workflow (or tag the fixed commit). The gate also applies to a manual dispatch, for the commit it runs on. The required list is `REQUIRED_WORKFLOWS` in the script; its tests run with `pnpm test:scripts`.
