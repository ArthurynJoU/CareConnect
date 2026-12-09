# CareConnect

Built with SvelteKit, TypeScript, Tailwind CSS (with typography plugin), ESLint, Prettier, and the Vercel adapter. Scaffolded with [`sv`](https://github.com/sveltejs/cli):

```sh
npx sv@1.8.0 create --template minimal --types ts --add prettier eslint tailwindcss="plugins:typography" sveltekit-adapter="adapter:vercel" --install npm careConnect
```

## Developing

Install dependencies and start a development server:

```sh
npm install
npm run dev

# or start the server and open the app in a new browser tab
npm run dev -- --open
```

## Scripts

| Command           | Description                                   |
| ----------------- | --------------------------------------------- |
| `npm run dev`     | Start the dev server                          |
| `npm run build`   | Create a production build                     |
| `npm run preview` | Preview the production build                  |
| `npm run check`   | Type-check with `svelte-check`                |
| `npm run lint`    | Check formatting (Prettier) and lint (ESLint) |
| `npm run format`  | Format all files with Prettier                |

## Adding features

Add integrations with `sv add`:

```sh
npx sv add
```
