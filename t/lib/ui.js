// Admin UI with fixtures and a browser for every test file (must be torn down even if tests fail)
import ServerStarter from '@mojolicious/server-starter';
import {chromium} from 'playwright';

export const skipUnlessOnline =
  process.env.TEST_ONLINE === undefined ? {skip: 'set TEST_ONLINE to enable this test'} : {};

export async function launchUi(schema) {
  // Every test file is a separate process
  process.env.MINION_UI_SCHEMA = schema;

  const server = await ServerStarter.newServer();
  await server.launch('perl', ['t/wrappers/ui.pl']);

  const browser = await chromium.launch(process.env.TEST_HEADLESS === '0' ? {headless: false, slowMo: 500} : {});
  const context = await browser.newContext();
  const page = await context.newPage();
  const url = `${server.url()}/minion`;

  const errorLogs = [];
  page.on('console', message => {
    if (message.type() === 'error') errorLogs.push(message.text());
  });
  page.on('pageerror', error => errorLogs.push(error.message));

  const teardown = async () => {
    await context.close();
    await browser.close();
    await server.close();
  };

  return {server, browser, context, page, url, errorLogs, teardown};
}

export function assertNoConsoleErrors(t, errorLogs) {
  for (const message of errorLogs) t.comment(`Unexpected console error: ${message.replace(/\s+/g, ' ')}`);
  t.equal(errorLogs.length, 0, 'no console errors');
}

// Data is loaded after navigation
export async function loaded(page, action) {
  const list = res => res.request().method() === 'GET' && /\/api\/(jobs|locks|schedules|workers)\?/.test(res.url());
  await Promise.all([page.waitForResponse(list), action()]);
  await page.locator('table[aria-busy=true]').waitFor({state: 'detached'});
}

// Total from the list header ("30 jobs")
export async function total(page) {
  return page.locator('.minion-list-title').evaluate(el =>
    [...el.children]
      .map(child => child.textContent.trim())
      .filter(text => text !== '')
      .join(' ')
  );
}
