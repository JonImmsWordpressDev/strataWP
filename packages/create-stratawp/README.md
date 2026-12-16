# create-stratawp

Create modern WordPress themes with StrataWP using one command.

## Usage

```bash
npx create-stratawp my-theme
```

This will guide you through creating a new WordPress theme with:

- TypeScript & React support
- Vite for lightning-fast HMR
- Block Theme (FSE) architecture
- Modern tooling and best practices

### Without prompts

Every prompt has a flag. `--yes` accepts the defaults for the rest and skips the WordPress linking step, which suits CI:

```bash
npx create-stratawp my-theme --yes --template minimal --css vanilla --author "Ada Lovelace"
```

Run `npx create-stratawp --help` for every option.

## What's Inside

This package is a thin wrapper that installs and runs [@stratawp/cli](https://www.npmjs.com/package/@stratawp/cli).

For more information, visit the [StrataWP repository](https://github.com/JonImmsWordpressDev/StrataWP).

## Requirements

- Node.js 22.12+
- WordPress 6.7+
- PHP 8.1+

## Documentation

- [Getting Started Guide](https://github.com/JonImmsWordpressDev/StrataWP/blob/main/GETTING_STARTED.md)
- [Documentation](https://github.com/JonImmsWordpressDev/StrataWP#readme)

## License

GPL-3.0-or-later
