---
'@stratawp/cli': patch
---

`stratawp deploy:setup` saves to the theme's own `.stratawp-deploy.json` when you run it in a theme folder (one with a `style.css` that has a `Theme Name` header). It used to always save to the global `~/.stratawp/deploy-config.json`, so every theme on the machine saw every other theme's environments. Outside a theme folder it still saves to the global file. Either way it now prints the file it wrote, and `deploy:list` shows the file it read. A theme without a `.stratawp-deploy.json` still reads the global file, so existing setups keep working; the first time `deploy:setup` creates a theme's project file it lists the global environments and offers to copy the ones you pick.

Passwords and SSH key passphrases are now always saved as `${STRATAWP_DEPLOY_<ENVIRONMENT>_PASSWORD}` and `..._PASSPHRASE` references to `.env`. Before, the passphrase was saved in plain text, and so was the password if you chose "Configuration file"; that choice is gone. What you type at the prompts is used only to test the connection.
