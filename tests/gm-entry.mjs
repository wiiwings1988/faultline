/** Use the same command bar as a player. Shift+Enter leaves a waiting match at tick zero. */
export async function revealGM(page) {
  const toggle = page.locator('#gm-toggle')
  if (await toggle.isVisible()) return
  await page.keyboard.press(await page.locator('#hud [data-action="start"]').isVisible() ? 'Shift+Enter' : 'Enter')
  await page.locator('.hud-cheat-input').fill('显示 GM 面板')
  await page.keyboard.press('Enter')
  await toggle.waitFor({state: 'visible'})
  await page.locator('#gm-panel').waitFor({state: 'visible'})
}
