#!/usr/bin/env node
import {assertNoConsoleErrors, launchUi, loaded, skipUnlessOnline} from './lib/ui.js';
import t from 'tap';

const rows = page => page.locator('tbody tr:has(input[name=id])');
const select = (page, id) => page.locator(`input[name=id][value="${id}"]`).check();
const toast = page => page.getByRole('status').last();

t.test('Minion admin UI - job actions', skipUnlessOnline, async t => {
  const {page, url, errorLogs, teardown} = await launchUi('minion_ui_job_actions');

  try {
    await t.test('Nothing selected', async t => {
      await loaded(page, () => page.goto(`${url}/jobs`));
      for (const name of ['Retry', 'Stop', 'Remove', 'Signal']) {
        t.ok(await page.getByRole('button', {name}).isDisabled(), `${name} is disabled`);
      }
      await select(page, 30);
      t.ok(await page.getByRole('button', {name: 'Retry'}).isEnabled(), 'enabled with a selection');
    });

    await t.test('Retry', async t => {
      await loaded(page, () => page.goto(`${url}/jobs?state=failed`));
      await select(page, 3);
      await loaded(page, () => page.getByRole('button', {name: 'Retry'}).click());
      t.equal(await toast(page).innerText(), 'All selected jobs retried.', 'success notification');
      t.match(await toast(page).getAttribute('class'), /minion-toast-success/, 'success toast');
      t.ok(await toast(page).locator('.fa-circle-check').isVisible(), 'with an icon');
      t.match(page.url(), /\/minion\/jobs\?id=3$/, 'retried job is shown');
      t.match(await rows(page).innerText(), /inactive\s+waiting/, 'job is waiting again');
      await page.getByRole('navigation').getByRole('link', {name: 'Failed 0'}).waitFor();
      t.pass('no failed jobs left');
    });

    await t.test('Toasts disappear on their own', async t => {
      await page.waitForFunction(() => document.querySelector('[role=status]') === null, null, {timeout: 5000});
      t.pass('toast is gone');
    });

    await t.test('Stop', async t => {
      await loaded(page, () => page.goto(`${url}/jobs?state=active`));
      await select(page, 4);
      await loaded(page, () => page.getByRole('button', {name: 'Stop'}).click());
      t.equal(await toast(page).innerText(), 'Trying to stop all selected jobs.', 'info notification');
      t.match(page.url(), /\?id=4$/, 'stopped job is shown');
    });

    await t.test('Signals', async t => {
      for (const signal of ['INT', 'TERM', 'USR1', 'USR2']) {
        await select(page, 4);
        await page.getByRole('button', {name: 'Signal'}).click();
        await loaded(page, () => page.getByRole('button', {name: signal, exact: true}).click());
        t.equal(
          await toast(page).innerText(),
          `Trying to send ${signal} signal to all selected jobs.`,
          `${signal} notification`
        );
      }
    });

    await t.test('Remove several jobs at once', async t => {
      await loaded(page, () => page.goto(`${url}/jobs?task=bulk&limit=50`));
      t.equal(await rows(page).count(), 25, 'all bulk jobs');
      await page.locator('thead input[type=checkbox]').check();
      t.equal(await page.locator('input[name=id]:checked').count(), 25, 'all jobs selected');
      await page.locator('thead input[type=checkbox]').uncheck();
      t.equal(await page.locator('input[name=id]:checked').count(), 0, 'all jobs deselected');

      await page.locator('thead input[type=checkbox]').check();
      await loaded(page, () => page.getByRole('button', {name: 'Remove'}).click());
      t.equal(await toast(page).innerText(), 'All selected jobs removed.', 'success notification');
      t.equal(await rows(page).count(), 0, 'jobs are gone');
      t.ok(await page.getByText('No jobs found').isVisible(), 'empty state');

      await loaded(page, () => page.goto(`${url}/jobs`));
      t.equal(await rows(page).count(), 5, 'other jobs remain');
      await page.getByRole('navigation').getByRole('link', {name: 'Inactive 2'}).waitFor();
      t.pass('navbar count updated');
    });

    assertNoConsoleErrors(t, errorLogs);
  } finally {
    await teardown();
  }
});
