import { expect, type Page } from '@playwright/test'

/**
 * Clicks a point of a dialog's map, relative to its size (0.5, 0.5 is the
 * centre). A click on the canvas, unlike `page.mouse`, first scrolls the map
 * into view: in a low window it lies below the dialog's edge (office#196).
 */
export async function clickMap(page: Page, dialogId: string, x: number, y: number) {
  const canvas = page.getByTestId(dialogId).locator('.stop-map canvas')
  await expect(canvas).toBeVisible()
  // Drawn and done moving (the map opens at the right place first). Without a
  // graphics card, on a busy computer, that takes longer than the usual 5 s.
  await expect(page.getByTestId(dialogId).locator('.stop-map [data-idle="true"]')).toBeVisible({ timeout: 20_000 })
  const box = (await canvas.boundingBox())!
  await canvas.click({ position: { x: box.width * x, y: box.height * y } })
}
