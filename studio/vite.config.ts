import { resolve } from "node:path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig, type Plugin } from "vite"

/** The head of a docs page: same title style, and the theme set before the first paint. */
const siteHead: Plugin = {
  name: "site-head",
  transformIndexHtml: {
    order: "post",
    handler: (html) => ({
      html: html.replace("<title>Studio</title>", "<title>Studio | director-harness</title>"),
      tags: [
        {
          tag: "meta",
          attrs: {
            name: "description",
            content:
              "Explore a finished project in the Studio: references, blockout shots, generated clips and the agent chat.",
          },
        },
        {
          tag: "script",
          children:
            'document.documentElement.classList.add(localStorage.getItem("theme") || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"))',
        },
      ],
    }),
  },
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  // Relative asset paths, so the build works at any path: the backend, Vercel or a subfolder.
  base: "./",
  plugins: [react(), tailwindcss(), mode === "site" && siteHead],
  // `--mode site` builds the app into the docs site; see src/lib/site.ts.
  build: mode === "site" ? { outDir: "../docs/studio", emptyOutDir: true } : {},
  resolve: {
    alias: {
      "@": resolve(import.meta.dirname, "./src"),
    },
  },
}))
