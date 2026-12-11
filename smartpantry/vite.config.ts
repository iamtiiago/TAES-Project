
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin, type PreviewServer, type ViteDevServer } from "vite";
import { VitePWA } from "vite-plugin-pwa";
import { createContinenteHandler } from "./server/continente.ts";
import { createRecipeSuggestionHandler } from "./server/recipeSuggestion.ts";
import { recipeSuggestionPath } from "./src/shared/recipeSuggestion.ts";

function recipeSuggestionApi(mode: string): Plugin {
  const env = loadEnv(mode, process.cwd(), "GROQ_");
  const handler = createRecipeSuggestionHandler(
    env.GROQ_API_KEY?.trim(),
    env.GROQ_MODEL?.trim() || "openai/gpt-oss-20b",
  );

  function attach({ middlewares }: ViteDevServer | PreviewServer) {
    middlewares.use((request, response, next) => {
      if (request.url?.split("?", 1)[0] !== recipeSuggestionPath) return next();
      void handler(request, response).catch(next);
    });
  }

  return { name: "recipe-suggestion-api", configureServer: attach, configurePreviewServer: attach };
}

function continenteApi(mode: string): Plugin {
  const { CONTINENTE_APP_ORIGIN } = loadEnv(mode, process.cwd(), "CONTINENTE_");
  const handler = createContinenteHandler(CONTINENTE_APP_ORIGIN?.trim().replace(/\/$/, ""));

  function attach({ middlewares }: ViteDevServer | PreviewServer) {
    middlewares.use((request, response, next) => {
      if (!request.url?.startsWith("/api/continente/")) return next();
      void handler(request, response).catch(next);
    });
  }

  return { name: "continente-api", configureServer: attach, configurePreviewServer: attach };
}

export default defineConfig(({ mode }) => ({
  plugins: [
    react(),
    recipeSuggestionApi(mode),
    continenteApi(mode),
    VitePWA({
      registerType: "prompt",

      manifest: {
        name: "SmartPantry",
        short_name: "SmartPantry",
        description: "Gestão de alimentos e despensa",
        theme_color: "#faf8f2",
        background_color: "#faf8f2",
        display: "standalone",
        start_url: "/",
      },

      workbox: {
        globPatterns: [
          "**/*.{js,css,html,ico,jpg,png,svg,webmanifest,ttf,woff,woff2}"
        ],
        navigateFallback: "index.html",
        navigateFallbackDenylist: [/^\/api\//],
        cleanupOutdatedCaches: true,
        clientsClaim: true,
      },
    }),
  ],
}));
