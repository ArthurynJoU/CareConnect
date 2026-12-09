# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

CareConnect: a SvelteKit 3 + Svelte 5 + TypeScript app, styled with Tailwind CSS v4 and deployed to Vercel. It is a fresh `sv` scaffold (minimal template), so no app code exists yet.

## Commands

```sh
npm run dev       # dev server (add -- --open to open a browser)
npm run build     # production build (Vercel adapter, output in .vercel/)
npm run preview   # serve the production build
npm run check     # svelte-kit sync + svelte-check (type check)
npm run lint      # prettier --check . && eslint .
npm run format    # prettier --write .
```

There is no test runner yet. Add one (e.g. `npx sv add vitest` or `playwright`) before writing tests. `npx sv add` lists the other integrations.

`.npmrc` sets `engine-strict=true`, so installs fail on an unsupported Node version.

## Setup that differs from older SvelteKit docs

- **No `svelte.config.js`.** SvelteKit 3 is configured in `vite.config.ts` through `sveltekit({ ... })`. The adapter and compiler options go there.
- **Runes mode is forced** for all project files (`compilerOptions.runes` in `vite.config.ts`). Use `$props`, `$state`, `$derived` and `{@render children()}`, not `export let` or `<slot>`.
- **`#lib` instead of `$lib`.** The alias is a Node subpath import in `package.json` (`"#lib/*": "./src/lib/*"`). Import as `#lib/assets/favicon.svg`.
- **Types come from `$app/tsconfig` and `$app/types`** (see `tsconfig.json`). Route types come from `./$types`, which `svelte-kit sync` generates (it runs in `prepare` and `check`).
- **Tailwind v4 has no `tailwind.config.js`.** It is set up in CSS: `src/routes/layout.css` (`@import 'tailwindcss'`, `@plugin '@tailwindcss/typography'`), loaded once by `src/routes/+layout.svelte`. Prettier's Tailwind class sorting reads this same file (`tailwindStylesheet`).

## Code style

Prettier: tabs, single quotes, no trailing commas, print width 100. ESLint uses typescript-eslint's type-checked rules (`recommendedTypeChecked`) plus `eslint-plugin-svelte`, so lint can catch type-level issues. `npm run lint` and `npm run check` should both pass before committing.

## GitHub

Remote is `ArthurynJoU/CareConnect`. Use the `Misha0q` gh account for PRs (`GH_TOKEN=$(gh auth token --user Misha0q) gh pr create ...`). The active account has no push access.
