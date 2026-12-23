import { expect, test } from "@playwright/test"
import { fileURLToPath } from "node:url"

const media = (name: string) =>
  fileURLToPath(new URL(`../../mock/fixtures/${name}`, import.meta.url))

test("a file attached in the composer becomes a reference and is sent as a mention", async ({
  page,
}) => {
  await page.goto("/")
  const chooser = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: "Add Attachment" }).click()
  await (await chooser).setFiles(media("image.png"))
  const dialog = page.getByRole("dialog", { name: "Add a reference" })
  await dialog.getByRole("combobox", { name: "What is it?" }).click()
  await page.getByRole("option", { name: "environment" }).click()
  await dialog.getByLabel("Name", { exact: true }).fill("Flooded Hall")
  await dialog.getByRole("button", { name: "Add", exact: true }).click()
  await expect(page.getByRole("article", { name: "Flooded Hall" })).toBeVisible()

  await page.getByRole("textbox", { name: /Ask for a change/ }).click()
  await page.keyboard.type("Set the fight here")
  const sent = page.waitForRequest((r) => r.method() === "POST" && r.url().endsWith("/chat"))
  await page.keyboard.press("Enter")
  expect((await sent).postDataJSON().message).toBe("Set the fight here @env:flooded-hall")
  await expect(page.getByText("tell me how many frames you want")).toBeVisible({
    timeout: 15_000,
  })
})

test("cancelling the upload form leaves the message alone", async ({ page }) => {
  await page.goto("/")
  const chooser = page.waitForEvent("filechooser")
  await page.getByRole("button", { name: "Add Attachment" }).click()
  await (await chooser).setFiles(media("image.png"))
  await page.getByRole("dialog", { name: "Add a reference" }).waitFor()
  await page.keyboard.press("Escape")
  await expect(page.getByRole("dialog")).toHaveCount(0)
  await expect(page.locator("[data-slot=aui_composer-shell] img")).toHaveCount(0)
  await page.getByRole("textbox", { name: /Ask for a change/ }).click()
  await page.keyboard.type("hello")
  await expect(page.getByRole("button", { name: "Send message" })).toBeEnabled()
})

test("stop ends the reply and the next message still works; a handoff comes back as a card", async ({
  page,
}) => {
  await page.goto("/")
  const input = page.getByRole("textbox", { name: /Ask for a change/ })
  await input.click()
  await page.keyboard.type("Slow the reveal down")
  await page.keyboard.press("Enter")
  await expect(page.getByText("I'll check the shot").last()).toBeVisible()
  await page.getByRole("button", { name: "Stop generating" }).click()
  await expect(page.getByRole("button", { name: "Send message" })).toBeVisible()

  await input.click()
  await page.keyboard.type("Build the handoff for @f3")
  await page.keyboard.press("Enter")
  await page.keyboard.press("Enter")
  const card = page.getByRole("figure").filter({ hasText: "Seedance handoff" })
  await expect(card.getByText(/as the layout and camera plan/)).toBeVisible()
  await expect(card.getByRole("link", { name: /Everything as zip/ })).toBeVisible()
  await expect(page.getByText("then paste the prompt")).toBeVisible()
  await page.waitForTimeout(500)
})

test("works by keyboard alone, with a visible focus ring", async ({ page }) => {
  await page.goto("/")
  await expect(page.getByRole("button", { name: "Lock blockout" })).toBeVisible()
  const reached: string[] = []
  for (let i = 0; i < 50; i++) {
    await page.keyboard.press("Tab")
    const at = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement
      const style = getComputedStyle(el)
      const visible = style.boxShadow !== "none" || style.outlineStyle !== "none"
      return {
        name: el.getAttribute("aria-label") ?? el.innerText.trim(),
        tag: el.tagName,
        visible,
      }
    })
    reached.push(at.name)
    if (at.tag !== "VIDEO") expect(at.visible, `focus ring on ${at.name}`).toBe(true)
    if (at.name === "Lock blockout") break
  }
  expect(reached.at(-1)).toBe("Lock blockout")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("tab", { name: /Scenes/ })).toHaveAttribute("aria-selected", "true")
  await page.getByRole("button", { name: "Locked" }).focus()
  await page.keyboard.press("Enter")
  await expect(page.getByRole("alertdialog")).toBeVisible()
  await page.keyboard.press("Tab")
  await page.keyboard.press("Enter")
  await expect(page.getByRole("button", { name: "Lock blockout" })).toBeVisible()
})

test("without a key the chat explains itself and the rest keeps working", async ({ page }) => {
  await page.goto("/")
  await page.getByRole("button", { name: "Settings" }).click()
  await page.getByRole("button", { name: "Clear" }).click()
  await expect(page.getByText("Anthropic API key cleared")).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByText("Turn on the agent")).toBeVisible()
  await expect(page.getByRole("button", { name: "Render all" })).toBeEnabled()
  await page.getByRole("button", { name: "Add key" }).click()
  await page.getByLabel("Anthropic API key").fill("sk-test")
  await page.getByRole("button", { name: "Save" }).last().click()
  await expect(page.getByText("Set", { exact: true })).toBeVisible()
  await page.keyboard.press("Escape")
  await expect(page.getByText("Turn on the agent")).toHaveCount(0)
})

test("a missing agent package asks for an install, not for a key", async ({ page }) => {
  await page.route("**/api/health", async (route) => {
    const response = await route.fetch()
    const health = await response.json()
    await route.fulfill({
      response,
      json: { ...health, agent: false, agent_reason: "sdk_missing" },
    })
  })
  await page.goto("/")
  await expect(page.getByText("pip install -r requirements.txt")).toBeVisible()
  await expect(page.getByRole("button", { name: "Add key" })).toHaveCount(0)
  await page.getByRole("button", { name: "Settings" }).click()
  await expect(page.getByRole("dialog").getByText("pip install -r requirements.txt")).toBeVisible()
})
