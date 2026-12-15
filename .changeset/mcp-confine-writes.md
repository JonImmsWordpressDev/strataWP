---
'@stratawp/mcp': minor
---

Scaffold tools refuse a `targetDir` outside the workspace root (`STRATAWP_MCP_ROOT`, or the server's working directory) and refuse to overwrite existing files unless `force: true` is passed. `bake_plan` only runs a `wpCli` of exactly `wp`, or a command listed in `STRATAWP_MCP_ALLOWED_WP_CLI`.
