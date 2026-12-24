/** The build inside the docs site: the example without a backend, and the switch to a live one. */
import { expect, test, type Page } from "@playwright/test"

const MOCK = "http://localhost:8797"
test.use({ baseURL: "http://localhost:5198" })

const useAddress = (page: Page, address: string) =>
  page.addInitScript((value) => {
    if (!sessionStorage.getItem("seeded")) localStorage.setItem("studio.backend", value)
    sessionStorage.setItem("seeded", "1")
  }, address)
const dialog = (page: Page) => page.getByRole("dialog", { name: "Connect your local backend" })

test("the example can be explored without a backend", async ({ page }) => {
  const problems: string[] = []
  page.on("pageerror", (e) => problems.push(String(e)))
  page.on("response", (r) => r.status() >= 400 && problems.push(`${r.status()} ${r.url()}`))
  await useAddress(page, "http://localhost:1")
  await page.goto("/studio/")
  await expect(page.getByText("Example project, read-only").first()).toBeVisible()
  await expect(page.getByRole("link", { name: "Trials" })).toHaveAttribute("href", "../trials.html")

  // Scenes: compare a clip, switch shots, read and copy the prompt
  await page.getByRole("radio", { name: /^s02 reveal/ }).click()
  await page.getByRole("button", { name: "Compare Wan 2.2, 4 steps with the blockout" }).click()
  await page.getByRole("button", { name: "Play both" }).click()
  await expect
    .poll(() =>
      page
        .locator("main figure video")
        .evaluateAll((all) => all.every((v) => (v as HTMLVideoElement).currentTime > 0.3))
    )
    .toBe(true)
  await expect(page.getByRole("textbox", { name: "Prompt for s02" })).toHaveValue(/walks out of/)
  await page.context().grantPermissions(["clipboard-read", "clipboard-write"])
  await page.getByRole("button", { name: "Copy prompt" }).click()
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^Cinematic shot/)

  // Blockout, a reference, the chat and the settings
  await page.getByRole("tab", { name: /Blockout/ }).click()
  await page.getByRole("tab", { name: "Contact sheet" }).first().click()
  await expect(page.getByRole("img", { name: "Contact sheet of the blockout" })).toBeVisible()
  await page.getByRole("button", { name: "The hero, hero_front.webp" }).click()
  await expect(page.getByRole("dialog", { name: "The hero" })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByText("12 cm off the floor")).toBeVisible()
  await page.getByRole("button", { name: "Settings" }).click()
  await expect(page.getByRole("radio", { name: /ComfyUI/ })).toBeChecked()
  expect(problems).toEqual([])
})

test("everything that needs a backend opens the connect dialog, never an error", async ({
  page,
}) => {
  await useAddress(page, "http://localhost:1")
  await page.goto("/studio/")
  const asks = async (act: () => Promise<void>) => {
    await act()
    await expect(dialog(page)).toBeVisible()
    await page.waitForTimeout(150) // the dialog listens for Escape a moment after it appears
    await page.keyboard.press("Escape")
    await expect(dialog(page)).toHaveCount(0)
  }
  const click = (name: string | RegExp) => () =>
    page
      .getByRole("button", { name, exact: typeof name === "string" })
      .first()
      .click()

  await asks(click("Generate"))
  await asks(click("Locked"))
  await asks(click("Add result"))
  await asks(click("Upscale to 1080p, 60 fps"))
  await asks(() => page.getByRole("radio", { name: "Good" }).first().click())
  await asks(click("Add character"))
  await asks(click("Edit"))
  await asks(click("Write the handoff for s01"))
  await asks(async () => {
    await page.getByRole("button", { name: "Blade of the hollow tree" }).click()
    await page.getByRole("menuitem", { name: "New project" }).click()
  })
  await page.getByRole("tab", { name: /Blockout/ }).click()
  await asks(click("Render all"))

  const input = page.getByRole("textbox", { name: /Ask for a change/ })
  await input.click()
  await page.keyboard.press("ControlOrMeta+a")
  await page.keyboard.type("Lower the camera")
  await asks(() => page.keyboard.press("Enter"))
  await expect(input).toHaveText("Lower the camera")

  await page.getByRole("button", { name: "Settings" }).click()
  await asks(() => page.getByRole("radio", { name: /Manual/ }).click())
  await asks(click("Test"))
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(0)
})

test("Connect explains a wrong address and goes live on the right one", async ({ page }) => {
  await useAddress(page, "http://localhost:1")
  await page.goto("/studio/")
  await page.getByRole("button", { name: /Example project, read-only/ }).click()
  const address = dialog(page).getByLabel("Backend address")
  const connect = dialog(page).getByRole("button", { name: "Connect", exact: true })
  await connect.click()
  await expect(dialog(page).getByText("Nothing answered at http://localhost:1.")).toBeVisible()
  await address.fill("localhost:8797/")
  await connect.click()
  await expect(page.getByText("Your backend is connected")).toBeVisible()
  await expect(page.getByRole("button", { name: "Backend: Connected" })).toBeVisible()
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.getByText("Example project, read-only")).toHaveCount(0)

  // Remembered: no example and no toast on the next visit
  await page.reload()
  await expect(page.getByRole("button", { name: "Backend: Connected" })).toBeVisible()
  await expect(page.getByText("Your backend is connected")).toHaveCount(0)
})

test("goes live by itself when the backend starts, and offers the example when it stops", async ({
  page,
}) => {
  await useAddress(page, MOCK)
  await page.route(`${MOCK}/**`, (route) => route.abort())
  await page.goto("/studio/")
  await page.getByRole("button", { name: "Locked" }).click()
  await expect(dialog(page)).toBeVisible()
  await page.unroute(`${MOCK}/**`)
  await expect(page.getByText("Your backend is connected")).toBeVisible({ timeout: 15_000 })
  await expect(dialog(page)).toHaveCount(0)
  await expect(page.getByRole("button", { name: "Backend: Connected" })).toBeVisible()

  await page.route(`${MOCK}/**`, (route) => route.abort())
  await page.getByRole("button", { name: "Show the example" }).click({ timeout: 30_000 })
  await expect(page.getByText("Example project, read-only").first()).toBeVisible()
})

for (const scheme of ["dark", "light"] as const) {
  test(`shares its theme with the docs pages, starting from a ${scheme} system`, async ({
    page,
  }) => {
    const other = scheme === "dark" ? "light" : "dark"
    const colours = () =>
      page.evaluate(() => {
        const bar = getComputedStyle(document.querySelector("header")!)
        const page = getComputedStyle(document.body)
        return [page.backgroundColor, page.color, bar.backgroundColor, bar.borderBottomColor]
      })
    const same = async () => {
      await page.goto("/studio.html")
      const docs = await colours()
      await page.goto("/studio/")
      await expect(page.getByRole("link", { name: "Trials" })).toBeAttached()
      expect(await colours()).toEqual(docs)
      return docs[0]
    }
    await page.emulateMedia({ colorScheme: scheme })
    await useAddress(page, "http://localhost:1")
    const first = await same()

    // Switched on a docs page, then in the Studio
    await page.goto("/studio.html")
    await page.locator("#themeToggle").click()
    expect(await same()).not.toBe(first)
    await expect(page.locator("html")).toHaveClass(other)
    await page.getByRole("button", { name: "Switch between light and dark" }).click()
    await expect(page.locator("html")).toHaveClass(scheme)
    expect(await same()).toBe(first)
  })
}

test("only a self-hosted copy asks for STUDIO_ORIGINS", async ({ page }) => {
  for (const [origin, lines] of [
    ["https://director-harness.priyanshusah.com", 0],
    ["https://director-harness.vercel.app", 0],
    ["https://studio.example", 1],
  ] as const) {
    await page.route(`${origin}/**`, async (route) =>
      route.fulfill({
        response: await route.fetch({
          url: route.request().url().replace(origin, "http://localhost:5198"),
        }),
      })
    )
    await page.goto(`${origin}/studio/`)
    await page
      .getByRole("button", { name: /Example project, read-only/ })
      .first()
      .click()
    await expect(dialog(page).getByText("ghcr.io/xotempestox/director-harness")).toBeVisible()
    await expect(dialog(page).getByText(`STUDIO_ORIGINS=${origin}`)).toHaveCount(lines)
  }
})
