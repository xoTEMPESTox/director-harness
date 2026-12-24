import { readFileSync } from "node:fs"
import { expect, test } from "vitest"

// @ts-expect-error a plain script, without types
import { siteTokens } from "../../scripts/site-tokens.mjs"

test("the app's colours are the docs site's, in both themes", () => {
  const committed = readFileSync("src/site-tokens.css", "utf8").replace(/\r\n/g, "\n")
  expect(committed).toBe(siteTokens())
  const [light, dark] = committed.split(".dark {")
  for (const theme of [light, dark]) expect(theme).toMatch(/--site-bg:[^]*--site-text:/)
})
