/** `npm run build:site` puts the app inside the docs site, at docs/studio/. There it wears the site's top bar. */
export const SITE = import.meta.env.MODE === "site"

/** From docs/studio/ to the site's pages and media. */
export const SITE_ROOT = "../"

/** The same links as the nav in docs/*.html. */
export const SITE_LINKS = [
  { label: "Home", href: `${SITE_ROOT}index.html` },
  { label: "Harness", href: `${SITE_ROOT}harness.html` },
  { label: "Trials", href: `${SITE_ROOT}trials.html` },
  { label: "Studio", href: `${SITE_ROOT}studio.html`, current: true },
  { label: "GitHub", href: "https://github.com/xoTEMPESTox/director-harness" },
]
