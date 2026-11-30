#!/usr/bin/env node
import os from 'node:os';
import {assertNoConsoleErrors, launchUi, loaded, skipUnlessOnline, total} from './lib/ui.js';
import t from 'tap';

const rows = page => page.locator('tbody tr:has(td a)');

t.test('Minion admin UI - workers', skipUnlessOnline, async t => {
  const {page, url, errorLogs, teardown} = await launchUi('minion_ui_workers');

  try {
    await t.test('List', async t => {
      await loaded(page, () => page.goto(`${url}/workers`));
      t.equal(await page.title(), 'Minion - Workers', 'right title');
      t.equal(await total(page), '2 workers', 'right total');
      t.equal(await rows(page).count(), 2, 'two workers');

      const [idle, busy] = await rows(page).allInnerTexts();
      t.match(idle, new RegExp(`^\\s*3\\s+${os.hostname()}\\s+\\d+\\s+a few seconds ago\\s+idle\\s*$`), 'idle worker');
      t.match(busy, /^\s*2\s+\S+\s+\d+\s+a few seconds ago\s+Related\s+busy\s*$/, 'busy worker');
    });

    await t.test('Details', async t => {
      const details = page.locator('pre', {hasText: 'id: 2'});
      t.notOk(await details.isVisible(), 'details are collapsed');
      await rows(page).nth(1).getByRole('button', {name: 'Show details'}).click();
      await details.waitFor();
      t.match(await details.innerText(), /^jobs:\n {2}- '4'$/m, 'right jobs');
      t.match(await details.innerText(), /^host: /m, 'has host');
    });

    await t.test('Links', async t => {
      await loaded(page, () => rows(page).nth(1).getByRole('link', {name: '2', exact: true}).click());
      t.match(page.url(), /workers\?id=2$/, 'id filter');
      t.equal(await rows(page).count(), 1, 'one worker');

      await rows(page).getByRole('button', {name: 'Related'}).click();
      await loaded(page, () => page.getByRole('link', {name: 'Jobs'}).click());
      t.equal(await page.title(), 'Minion - Jobs', 'jobs page');
      t.match(page.url(), /jobs\?id=4$/, 'job of the worker');

      await loaded(page, () => page.goto(`${url}/workers?id=99`));
      t.equal(await rows(page).count(), 0, 'no workers');
      t.ok(await page.getByText('No workers found').isVisible(), 'empty state');
    });

    assertNoConsoleErrors(t, errorLogs);
  } finally {
    await teardown();
  }
});
