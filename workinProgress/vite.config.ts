import vinext from "vinext";
import { defineConfig } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";

// vinext (Next.js on Vite) with the Cloudflare plugin: the server code runs in workerd, also under
// `npm run dev`. Settings come from .env (DATABASE_URL, RECOMMENDER_URL, SMS_*); all data is in
// PostgreSQL, so there are no Cloudflare storage bindings.
export default defineConfig({
  plugins: [
    vinext(),
    cloudflare({
      viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
      inspectorPort: false,
      config: {
        main: "./worker/index.ts",
        compatibility_flags: ["nodejs_compat"],
      },
    }),
  ],
});
