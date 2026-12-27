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
