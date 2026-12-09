# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

CareConnect: a SvelteKit 3 + Svelte 5 + TypeScript app, styled with Tailwind CSS v4 and deployed to Vercel. The design lives in the Figma file "WebEngineering" (read it with `/figma-read`); the theme and UI components are built, the pages are not yet.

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
- **`#lib` instead of `$lib`.** The alias is a Node subpath import in `package.json` (`"#lib/*": "./src/lib/*"`), so imports need the file extension: `#lib/assets/favicon.svg`, `#lib/components/ui/Button.svelte`, and `.js` for TypeScript files (`#lib/routes.js` loads `routes.ts`).
- **`$app/env`, not `$app/environment`** (for `dev`, `browser`).
- **Links must be resolved.** The lint rule `svelte/no-navigation-without-resolve` rejects plain `href` strings. Use `resolve('/route')` from `$app/paths`, or a value typed `ResolvedPathname` (from `$app/types`). `resolve()` only accepts routes that exist, so pages from the design that aren't built yet are listed in `src/lib/routes.ts` (`plannedRoutes`). When you add one of those pages, switch its links to `resolve()` and delete the entry.
- **Types come from `$app/tsconfig` and `$app/types`** (see `tsconfig.json`). Route types come from `./$types`, which `svelte-kit sync` generates (it runs in `prepare` and `check`).
- **Tailwind v4 has no `tailwind.config.js`.** It is set up in CSS: `src/routes/layout.css` (`@import 'tailwindcss'`, `@plugin '@tailwindcss/typography'`), loaded once by `src/routes/+layout.svelte`. Prettier's Tailwind class sorting reads this same file (`tailwindStylesheet`).

## Theme and components

- **Tokens** are in `src/routes/layout.css` (`@theme`), taken from the Figma variable collection "CareConnect tokens". Tailwind's default colors, text sizes and radii are removed, so only these exist. Some names differ from Figma to avoid classes like `text-text`: `canvas` = `color/bg`, `line` = `color/border`, `ink` / `ink-muted` = `color/text` / `text-muted`. Use `bg-surface`, `text-ink-muted`, `border-line`, `text-primary`, `bg-danger-soft`, and so on.
- **Dark mode** is built into each color through `light-dark()`, and follows the system setting. Don't add `dark:` variants for token colors. `<html data-theme="light|dark">` forces a mode.
- **Sizes are 1:1 with Figma**, on purpose (users include older people): the smallest text is 24px, and buttons and inputs are 60–68px tall. Type uses one token per Figma text style, each setting size, line height and weight: `text-h1`, `text-h2`, `text-h3`, `text-body`, `text-body-strong`, `text-label`, `text-button`, `text-logo`. Use these instead of `font-*` classes; the only exception is the mobile logo (24/34 bold), which has no Figma style. Spacing uses Tailwind's 4px scale (Figma `space/xs`–`2xl` = 2, 3, 4, 6, 8, 12). Radius: `rounded-sm` 8, `rounded-md` 12, `rounded-lg` 16.
- **Components** are in `src/lib/components/ui/`. Each file's top comment names its Figma component. Variants are props, not separate components (`Button variant="danger"`, `StatusPill status="report-due"`). Check here before building UI. Icons come from `@lucide/svelte`, imported one by one (`@lucide/svelte/icons/phone`). Inter is self-hosted through `@fontsource-variable/inter`.
- **`/dev/components`** shows every component and variant, with a light/dark switch. It only works under `npm run dev` and returns a 404 in production. Add new components and variants there.
- Copy is still English literals; there is no i18n yet.

## Pages

- Figma has desktop (1440) and mobile (390) frames per screen; layout between them is ours to decide. Pages build mobile-first and switch with `md:`/`lg:`; sections inside a page use container queries (`@container` on `<main>`, then `@lg:`, `@2xl:`…), because the sidebar changes the space they get.
- Each area has a layout with its navigation: `src/routes/volunteer/+layout.svelte` holds the header, the sidebar (from `lg`) and the bottom tab bar (below `lg`). Data is mocked in `+layout.ts` / `+page.ts` until there is a backend; `[id]` routes look the id up in an inline map and `error(404)` otherwise. Buttons without a backend action (Accept, Send report) just navigate to the next screen so the flow can be clicked through.
- Check new pages at 390, 768, 1024 and 1440 for horizontal overflow; the 24px type leaves little room.

## Code style

Prettier: tabs, single quotes, no trailing commas, print width 100. ESLint uses typescript-eslint's type-checked rules (`recommendedTypeChecked`) plus `eslint-plugin-svelte`, so lint can catch type-level issues. `npm run lint` and `npm run check` should both pass before committing.

## GitHub

Remote is `ArthurynJoU/CareConnect`. Use the `Misha0q` gh account for PRs (`GH_TOKEN=$(gh auth token --user Misha0q) gh pr create ...`). The active account has no push access.
