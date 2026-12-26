export async function expandQuickThread(page) {
  const selector = '[data-quick-thread]:enabled';
  await page.waitForSelector(selector, { visible: true });
  if (await page.$eval(selector, node => node.getAttribute('aria-expanded') === 'false')) {
    await page.locator(selector).click();
  }
  await page.waitForSelector('.thread-composer .markdown-source', { visible: true });
}
