#!/usr/bin/env node
import {assertNoConsoleErrors, launchUi, loaded, skipUnlessOnline, total} from './lib/ui.js';
import t from 'tap';

const rows = page => page.locator('tbody tr:has(input[name=name])');
const row = (page, name) => page.locator(`tbody tr:has(input[name=name][value="${name}"])`);
const names = page => rows(page).evaluateAll(trs => trs.map(tr => tr.cells[2].innerText));
const toast = page => page.getByRole('status').last();

t.test('Minion admin UI - locks', skipUnlessOnline, async t => {
  const {page, url, errorLogs, teardown} = await launchUi('minion_ui_locks');

  try {
    await t.test('List', async t => {
      await loaded(page, () => page.goto(`${url}/locks`));
      t.equal(await page.title(), 'Minion - Locks', 'right title');
      t.equal(await total(page), '2 locks', 'right total');
      t.same(await names(page), ['cache_rebuild', 'nightly_import'], 'newest first');
      t.match(
        await row(page, 'nightly_import').innerText(),
        /^\s*1\s+nightly_import\s+in an hour\s*$/,
        'id and expiry'
      );
    });

    await t.test('Filter', async t => {
      await loaded(page, () => row(page, 'nightly_import').getByRole('link', {name: 'nightly_import'}).click());
      t.match(page.url(), /locks\?name=nightly_import$/, 'name filter');
      t.same(await names(page), ['nightly_import'], 'only one lock');

      await loaded(page, () => page.goto(`${url}/locks?name=nope`));
      t.equal(await rows(page).count(), 0, 'no locks');
      t.ok(await page.getByText('No locks found').isVisible(), 'empty state');

      const filter = page.getByLabel('Filter locks');
      t.equal(await filter.inputValue(), 'name=nope', 'current filter is shown');
      await loaded(page, () => filter.fill('cache_rebuild nightly_import').then(() => filter.press('Enter')));
      t.match(page.url(), /locks\?name=cache_rebuild&name=nightly_import$/, 'bare words are names');
      t.same(await names(page), ['cache_rebuild', 'nightly_import'], 'both locks');
    });

    await t.test('Unlock', async t => {
      await loaded(page, () => page.goto(`${url}/locks`));
      await row(page, 'cache_rebuild').locator('input').check();
      await loaded(page, () => page.getByRole('button', {name: 'Unlock'}).click());
      t.equal(await toast(page).innerText(), 'All selected named locks released.', 'success notification');
      t.same(await names(page), ['nightly_import'], 'one lock left');
      await page.getByRole('navigation').getByRole('link', {name: 'Locks 1'}).waitFor();
      t.pass('navbar count updated');

      await page.locator('thead input[type=checkbox]').check();
      await loaded(page, () => page.getByRole('button', {name: 'Unlock'}).click());
      t.equal(await toast(page).innerText(), 'All selected named locks released.', 'success notification');
      t.ok(await page.getByText('No locks found').isVisible(), 'all gone');
    });

    assertNoConsoleErrors(t, errorLogs);
  } finally {
    await teardown();
  }
});
