// Ways through the menu, by real clicks, for the browser suites.
/** From the main menu to Training. */
export const training = page => page.locator('#open-training').click();
/** Opens one page of Settings from Training or a paused session, does `work` there, and comes back. */
export async function settings(page, tab, work) {
  await page.locator('#training-settings').click(); await page.locator('#tab-' + tab).click();
  await work(); await page.locator('.screen-settings .back').click();
}
/** Switches off the named boxes on the Realism page. */
export const off = (page, ...ids) => settings(page, 'realism', async () => { for (const id of ids) await page.locator('#' + id).uncheck(); });
/** Chooses the kind of wind on the Conditions page. */
export const wind = (page, mode) => settings(page, 'conditions', () => page.locator('#wind-mode').selectOption(mode));
/** Opens the rifle workbench from the Rifles page. The menu stays on Settings behind it. */
export async function equip(page) {
  await page.waitForTimeout(100); // A workbench that has just closed returns to Training a moment later.
  if (await page.locator('#training-settings').isVisible()) await page.locator('#training-settings').click();
  await page.locator('#tab-rifles').click(); await page.locator('#settings-equipment').click();
}
