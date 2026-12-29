// Studio confirmations now live in the native top layer. Browser dialogs are
// still independent events (for example, beforeunload during a page reload).
export async function answerStudioPrompt(page, accept, kind = 'confirm') {
  const selector = `dialog.studio-prompt:modal [data-prompt="${kind}"]`;
  await page.waitForSelector(selector, { visible: true });
  const message = await page.$eval(selector, form => form.innerText);
  const action = accept ? '.prompt-confirm' : '.prompt-cancel';
  await page.click(selector + ' ' + action);
  await page.waitForSelector(selector, { hidden: true });
  return message;
}

export async function discardEditorChangesAndLeave(page) {
  const dialog = 'dialog[aria-labelledby="editor-return-title"]:modal';
  await page.locator(dialog + ' button.danger')
    .filter(button => button.textContent.trim() === '放弃修改并离开')
    .click();
  await page.waitForSelector(dialog, { hidden: true });
}

// Only for flows that already accepted every browser confirmation. Leave
// alerts, text entry and the dedicated publish/delete reviews to the scenario.
export async function acceptStudioConfirmations(page) {
  function watchConfirmations() {
    const observer = new MutationObserver(() => {
      document.querySelector('dialog.studio-prompt:modal [data-prompt="confirm"] .prompt-confirm')?.click();
    });
    observer.observe(document, { subtree: true, attributes: true, attributeFilter: ['open'] });
  }
  await page.evaluateOnNewDocument(watchConfirmations);
  await page.evaluate(watchConfirmations);
}
