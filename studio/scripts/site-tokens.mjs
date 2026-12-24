/**
 * Copies the docs site's colours, sizes and display typeface into the app: docs/assets/style.css is the source,
 * src/site-tokens.css the result, with every --x renamed to --site-x. `npm run build:site` runs it. The result is
 * committed because the Docker build has no docs folder.
 */
import { copyFileSync, readFileSync, writeFileSync } from "node:fs"

const docs = new URL("../../docs/assets/", import.meta.url)
const src = new URL("../src/", import.meta.url)

/** The custom properties of the first top-level block whose selector list has this selector. */
function tokens(css, selector) {
  for (const [, selectors, body] of css.matchAll(/^([^\s/@}][^{}]*)\{([^}]*)\}/gm)) {
    if (!selectors.split(",").some((s) => s.trim() === selector)) continue
    const found = body.match(/--[\w-]+\s*:[^;]+;/g)
    if (found)
      return found.map((t) => `  ${t.replace(/\s+/g, " ").replace(/--(?=[a-z])/g, "--site-")}`)
  }
  throw new Error(`No custom properties under ${selector} in docs/assets/style.css`)
}

export function siteTokens() {
  const css = readFileSync(new URL("style.css", docs), "utf8")
  return [
    "/* Generated from docs/assets/style.css by scripts/site-tokens.mjs. Don't edit. */",
    ":root {",
    ...tokens(css, ":root"),
    "}",
    ".dark {",
    ...tokens(css, '[data-theme="dark"]'),
    "}",
    "",
  ].join("\n")
}

if (process.argv.includes("--write")) {
  writeFileSync(new URL("site-tokens.css", src), siteTokens())
  for (const file of ["archivo-112.woff2", "OFL.txt"])
    copyFileSync(new URL(`vendor/fonts/${file}`, docs), new URL(`fonts/${file}`, src))
}
