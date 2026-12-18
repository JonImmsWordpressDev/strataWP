---
'@stratawp/cli': patch
'create-stratawp': patch
---

A new theme no longer names the StrataWP author as its own. Scaffolding without `--author` (for example with `--yes`, or by pressing Enter at the author prompt) kept the template's `Author: Jon Imms`, its `Author URI` and the `Contributors: jonimms` line in `readme.txt`. The author now defaults to your `git config user.name` (also offered as the prompt's default), or the placeholder `Your Name` when git has none, and is written to `style.css`, `readme.txt` (`Contributors`), and `package.json`. The template's `Author URI` line is removed.
