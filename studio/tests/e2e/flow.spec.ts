import { expect, test } from "@playwright/test"
import { fileURLToPath } from "node:url"

const media = (name: string) =>
  fileURLToPath(new URL(`../../mock/fixtures/${name}`, import.meta.url))

test("the whole flow: references, render, chat, lock, handoff, generate, add result, verdict", async ({
  page,
}) => {
  const problems: string[] = []
  page.on("console", (m) => m.type() === "error" && problems.push(m.text()))
  page.on("pageerror", (e) => problems.push(String(e)))
  await page.goto("/")
  await expect(page.getByRole("button", { name: "Backend: Connected" })).toBeVisible()

  // Reference image
  await page.getByRole("button", { name: "Add character" }).click()
  await page.locator("input[type=file]").last().setInputFiles(media("image.png"))
  await page.getByLabel("Name", { exact: true }).fill("Third Fighter")
  await page.getByRole("button", { name: "Add", exact: true }).click()
  const fighter = page.getByRole("article", { name: "Third Fighter" })
  await expect(fighter).toBeVisible()

  // Delete it again, whole
  await fighter.getByRole("button", { name: "Delete Third Fighter" }).click()
  await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click()
  await expect(fighter).toHaveCount(0)

  // Render two shots
  await page.getByRole("checkbox", { name: "Select s01 to render" }).click()
  await page.getByRole("checkbox", { name: "Select f3 to render" }).click()
  await page.getByRole("button", { name: "Render 2 selected" }).click()
  await expect(page.getByRole("region", { name: "Rendering" })).toBeVisible()
  await expect(page.getByText("Render finished")).toBeVisible()

  // Chat with an @-mention picked by keyboard
  const input = page.getByRole("textbox", { name: /Ask for a change/ })
  await input.click()
  await page.keyboard.type("Keep the sword lowered in @rev")
  await expect(page.getByRole("option", { name: /s02 reveal/ })).toBeVisible()
  await page.keyboard.press("Enter")
  await page.keyboard.type("please")
  const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/chat"))
  await page.keyboard.press("Enter")
  expect((await sent).postDataJSON().message).toMatch(
    /^Keep the sword lowered in @shot:s02\s+please$/
  )
  await expect(page.getByRole("button", { name: "Stop generating" })).toBeVisible()
  await expect(page.getByRole("figure").filter({ hasText: "s02 reveal" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Send message" })).toBeVisible({ timeout: 15_000 })

  // Lock, then hand off
  await page.getByRole("button", { name: "Lock blockout" }).click()
  await expect(page.getByRole("tab", { name: /Scenes/ })).toHaveAttribute("aria-selected", "true")
  await page.getByRole("radio", { name: /^s02 reveal/ }).click()
  await page.getByRole("button", { name: "Build handoff" }).click()
  await expect(page.getByRole("textbox", { name: "Prompt for s02" })).toHaveValue(/@Video 1/)

  // Switch provider in settings, generate with the prompt style that provider needs
  await page.getByRole("button", { name: "Settings" }).click()
  await page.getByRole("radio", { name: /ComfyUI/ }).click()
  await page.getByRole("button", { name: "Test" }).click()
  await expect(page.getByText(/ComfyUI 0\.49/)).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("combobox", { name: "Write the prompt for" })).toHaveText("Wan")
  await page.getByRole("button", { name: "Build handoff" }).click()
  await expect(page.getByRole("textbox", { name: "Prompt for s02" })).toHaveValue(
    /the control video/
  )
  await page.getByRole("button", { name: "Generate" }).click()
  await expect(page.getByRole("status").filter({ hasText: "Generating the clip" })).toBeVisible()
  await expect(page.getByRole("article", { name: "Wan 2.2 (ComfyUI)" })).toBeVisible({
    timeout: 20_000,
  })

  // Enhance it: a second entry, which cannot be enhanced again, next to the untouched original
  const wan = page.getByRole("article", { name: "Wan 2.2 (ComfyUI)" })
  await wan.getByRole("button", { name: "Upscale to 1080p, 60 fps" }).click()
  await expect(wan.getByText("Enhanced", { exact: true })).toBeVisible({ timeout: 20_000 })
  await expect(wan).toHaveCount(2)
  await expect(wan.getByText(/Made from Wan 2\.2 .*SeedVR2 7B/)).toBeVisible()
  await expect(wan.getByRole("button", { name: "Upscale to 1080p, 60 fps" })).toHaveCount(1)

  // Bring back a clip and mark it good
  await page.getByRole("button", { name: "Add result" }).click()
  await page.locator("input[type=file]").last().setInputFiles(media("clip.mp4"))
  await page.getByLabel("Model").fill("Seedance 2.0")
  await page.getByRole("button", { name: "Add clip" }).click()
  const added = page.getByRole("article", { name: "Seedance 2.0" })
  await added.getByRole("radio", { name: "Good" }).click()
  await expect(added.getByText("Current pick")).toBeVisible()

  // Both sides of the comparison play and pause together
  await page.getByRole("button", { name: "Play both" }).click()
  await page.waitForTimeout(1200)
  await page.getByRole("button", { name: "Pause both" }).click()
  const times = await page
    .locator("main figure video")
    .evaluateAll((all) => all.map((v) => (v as HTMLVideoElement).currentTime))
  expect(times[0]).toBeGreaterThan(0.3)
  expect(Math.abs(times[0] - times[1])).toBeLessThan(0.2)
  expect(problems).toEqual([])
})

test("a new project starts unrendered and usable", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Blade of the hollow tree" }).click()
  await page.getByRole("menuitem", { name: "New project" }).click()
  await page.getByLabel("Title").fill("Rooftop Chase!")
  await expect(page.getByLabel("Folder name")).toHaveValue("rooftop-chase")
  await page.getByRole("textbox", { name: "Brief" }).fill("# Chase\n\nTwo runners, one roof.")
  await page.getByRole("button", { name: "Create project" }).click()
  await expect(page.getByText("The animatic isn't rendered yet")).toBeVisible()
  await expect(page.getByRole("button", { name: "Lock blockout" })).toBeDisabled()
  await expect(page.getByRole("heading", { name: "Chase" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Add character" })).toBeVisible()
})

test("shows how to start the backend when there is none", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("studio.backend", "http://localhost:1"))
  await page.goto("/")
  await expect(page.getByText("docker compose up")).toBeVisible()
  await page.getByLabel("Backend address").fill("localhost:8797/")
  await page.getByRole("button", { name: "Connect", exact: true }).click()
  await expect(page.getByRole("button", { name: "Backend: Connected" })).toBeVisible()
})

test("a render refused because of a lock made elsewhere says so and shows the lock", async ({
  page,
  request,
}) => {
  const lock = (locked: boolean) =>
    request.post("http://localhost:8797/api/projects/malenia/lock", { data: { locked } })
  await lock(false)
  await page.goto("/")
  await expect(page.getByRole("button", { name: "Render all" })).toBeEnabled()
  await lock(true)
  await page.getByRole("button", { name: "Render all" }).click()
  await expect(page.getByText("The blockout is locked. Unlock it to render again.")).toBeVisible()
  await expect(page.getByRole("button", { name: "Locked" })).toBeVisible()
  await lock(false)
})

test("a key from the backend's environment can be replaced but not cleared", async ({ page }) => {
  await page.route("**/api/settings", async (route) => {
    const response = await route.fetch()
    const settings = await response.json()
    settings.agent.fields[0].source = "env"
    await route.fulfill({ response, json: settings })
  })
  await page.goto("/")
  await page.getByRole("button", { name: "Settings" }).click()
  await expect(page.getByText(/comes from the backend's environment/)).toBeVisible()
  await expect(page.getByRole("button", { name: "Replace" })).toBeVisible()
  await expect(page.getByRole("button", { name: "Clear" })).toHaveCount(0)
})

test("a failed job shows why without opening the log", async ({ page }) => {
  let polls = 0
  await page.route("**/api/jobs/*", (route) =>
    route.fulfill({
      json: {
        status: ++polls > 1 ? "error" : "running",
        progress: { done: 0, total: 13 },
        log_tail: polls > 1 ? "Blender ran out of memory" : "starting",
        outputs: null,
      },
    })
  )
  await page.goto("/")
  await page.getByRole("button", { name: "Render all" }).click()
  await expect(page.getByText("Rendering failed")).toBeVisible()
  await expect(page.getByText("Blender ran out of memory")).toBeVisible()
})
