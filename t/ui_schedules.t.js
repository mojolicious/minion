#!/usr/bin/env node
import {assertNoConsoleErrors, launchUi, loaded, skipUnlessOnline, total} from './lib/ui.js';
import t from 'tap';

const rows = page => page.locator('tbody tr:has(input[name=name])');
const row = (page, name) => page.locator(`tbody tr:has(input[name=name][value="${name}"])`);
const names = page => rows(page).evaluateAll(trs => trs.map(tr => tr.cells[2].innerText));
const toast = page => page.getByRole('status').last();

t.test('Minion admin UI - schedules', skipUnlessOnline, async t => {
  const {page, url, errorLogs, teardown} = await launchUi('minion_ui_schedules');

  try {
    await t.test('List', async t => {
      await loaded(page, () => page.goto(`${url}/schedules`));
      t.equal(await page.title(), 'Minion - Schedules', 'right title');
      t.equal(await total(page), '3 schedules', 'right total');
      t.same(await names(page), ['weekly_report', 'hourly_sync', 'daily_cleanup'], 'newest first');

      t.match(await row(page, 'daily_cleanup').innerText(), /test\s+0 4 \* \* \*\s+default/, 'task, cron and queue');
      t.match(await row(page, 'hourly_sync').innerText(), /test\s+0 \* \* \* \*\s+important/, 'custom queue');
      t.match(await row(page, 'daily_cleanup').innerText(), /a day ago\s+in (\d+ hours|an hour)/, 'last and next run');
      t.match(await row(page, 'hourly_sync').innerText(), /never\s+in /, 'never ran');
      t.match(await row(page, 'daily_cleanup').innerText(), /active/, 'active');
      t.match(await row(page, 'weekly_report').innerText(), /paused/, 'paused');
    });

    await t.test('Details', async t => {
      const details = page.locator('pre', {hasText: 'name: daily_cleanup'});
      t.notOk(await details.isVisible(), 'details are collapsed');
      await row(page, 'daily_cleanup').getByRole('button', {name: 'Show details'}).click();
      await details.waitFor();
      t.match(await details.innerText(), /^cron: 0 4 \* \* \*$/m, 'right cron');
      t.match(await details.innerText(), /^last_job: 1$/m, 'right last job');
    });

    await t.test('Links', async t => {
      await loaded(page, () => row(page, 'daily_cleanup').getByRole('link', {name: 'daily_cleanup'}).click());
      t.match(page.url(), /name=daily_cleanup/, 'name filter');
      t.same(await names(page), ['daily_cleanup'], 'only one schedule');

      await loaded(page, () => row(page, 'daily_cleanup').getByRole('link', {name: 'a day ago'}).click());
      t.equal(await page.title(), 'Minion - Jobs', 'jobs page');
      t.match(page.url(), /jobs\?id=1$/, 'last job');

      await loaded(page, () => page.goto(`${url}/schedules`));
      await loaded(page, () => row(page, 'hourly_sync').getByRole('link', {name: 'important'}).click());
      t.match(page.url(), /jobs\?queue=important$/, 'queue filter');

      await loaded(page, () => page.goto(`${url}/schedules?name=nope`));
      t.equal(await rows(page).count(), 0, 'no schedules');
      t.ok(await page.getByText('No schedules found').isVisible(), 'empty state');
    });

    await t.test('Pause and resume', async t => {
      await loaded(page, () => page.goto(`${url}/schedules`));
      await row(page, 'daily_cleanup').locator('input').check();
      await loaded(page, () => page.getByRole('button', {name: 'Pause'}).click());
      t.equal(await toast(page).innerText(), 'All selected schedules paused.', 'success notification');
      t.match(page.url(), /\?name=daily_cleanup$/, 'paused schedule is shown');
      t.match(await row(page, 'daily_cleanup').innerText(), /paused/, 'paused');
      await page.getByRole('navigation').getByRole('link', {name: 'Schedules 1'}).waitFor();
      t.pass('navbar count updated');

      await row(page, 'daily_cleanup').locator('input').check();
      await loaded(page, () => page.getByRole('button', {name: 'Resume'}).click());
      t.equal(await toast(page).innerText(), 'All selected schedules resumed.', 'success notification');
      t.match(await row(page, 'daily_cleanup').innerText(), /active/, 'active again');
    });

    await t.test('Remove', async t => {
      await loaded(page, () => page.goto(`${url}/schedules`));
      await page.locator('thead input[type=checkbox]').check();
      t.equal(await page.locator('input[name=name]:checked').count(), 3, 'all schedules selected');
      await loaded(page, () => page.getByRole('button', {name: 'Remove'}).click());
      t.equal(await toast(page).innerText(), 'All selected schedules removed.', 'success notification');
      await loaded(page, () => page.goto(`${url}/schedules`));
      t.ok(await page.getByText('No schedules found').isVisible(), 'all gone');
    });

    assertNoConsoleErrors(t, errorLogs);
  } finally {
    await teardown();
  }
});
