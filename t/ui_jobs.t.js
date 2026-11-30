#!/usr/bin/env node
import {assertNoConsoleErrors, launchUi, loaded, skipUnlessOnline, total} from './lib/ui.js';
import t from 'tap';

const rows = page => page.locator('tbody tr:has(input[name=id])');
const row = (page, id) => rows(page).filter({has: page.getByRole('link', {name: String(id), exact: true})});
const ids = page => rows(page).evaluateAll(trs => trs.map(tr => Number(tr.cells[1].innerText)));
const position = async page => `${await total(page)}, page ${await page.locator('.page-item.active').innerText()}`;

t.test('Minion admin UI - jobs', skipUnlessOnline, async t => {
  const {page, url, errorLogs, teardown} = await launchUi('minion_ui_jobs');

  try {
    await t.test('Newest jobs first, ten per page', async t => {
      await loaded(page, () => page.goto(`${url}/jobs`));
      t.equal(await page.title(), 'Minion - Jobs', 'right title');
      t.equal(await position(page), '30 jobs, page 1', 'right position');
      t.same(await ids(page), [30, 29, 28, 27, 26, 25, 24, 23, 22, 21], 'right jobs');
    });

    await t.test('Pagination', async t => {
      await loaded(page, () => page.getByRole('link', {name: 'Next'}).click());
      t.equal(await position(page), '30 jobs, page 2', 'second page');
      t.same(await ids(page), [20, 19, 18, 17, 16, 15, 14, 13, 12, 11], 'right jobs');

      await loaded(page, () => page.getByRole('link', {name: 'Last'}).click());
      t.equal(await position(page), '30 jobs, page 3', 'last page');
      t.same(await ids(page), [10, 9, 8, 7, 6, 5, 4, 3, 2, 1], 'right jobs');

      await loaded(page, () => page.getByRole('link', {name: 'Previous'}).click());
      t.equal(await position(page), '30 jobs, page 2', 'back to the second page');

      await loaded(page, () => page.getByRole('link', {name: 'First'}).click());
      t.equal(await position(page), '30 jobs, page 1', 'back to the first page');
    });

    await t.test('Jobs per page', async t => {
      await loaded(page, () => page.getByLabel('Per page').selectOption('20'));
      t.equal(await position(page), '30 jobs, page 1', 'twenty jobs');
      t.equal(await rows(page).count(), 20, 'twenty rows');
      await loaded(page, () => page.getByLabel('Per page').selectOption('10'));
      t.equal(await rows(page).count(), 10, 'back to ten rows');
    });

    await t.test('State, runtime and creation time', async t => {
      await loaded(page, () => page.goto(`${url}/jobs?limit=50`));
      t.match(
        await row(page, 1).innerText(),
        /test\s+default\s+a few seconds ago.+finished\s+a few seconds/s,
        'finished'
      );
      t.match(await row(page, 3).innerText(), /fail\s+default.+failed\s+a few seconds/s, 'failed');
      t.match(await row(page, 4).innerText(), /test\s+important.+active\s+a few seconds/s, 'active');
      t.match(await row(page, 5).innerText(), /inactive\s+an hour\s+delay/, 'delayed');
      t.match(await row(page, 6).innerText(), /bulk\s+default.+inactive\s+waiting/s, 'waiting');
    });

    await t.test('Job details', async t => {
      const details = page.locator('pre', {hasText: 'Something went wrong'});
      t.notOk(await details.isVisible(), 'details are collapsed');
      const widths = () =>
        row(page, 3)
          .locator('td')
          .evaluateAll(tds => tds.map(td => td.offsetWidth));
      const before = await widths();
      await row(page, 3).getByRole('button', {name: 'Show details'}).click();
      await details.waitFor();
      t.same(await widths(), before, 'the row does not move');
      const text = await details.innerText();
      t.match(text, /^id: 3$/m, 'right id');
      t.match(text, /^state: failed$/m, 'right state');
      t.match(text, /^task: fail$/m, 'right task');
      t.match(text, /^result: \|\n {2}Something went wrong$/m, 'right result');

      await row(page, 3).getByRole('button', {name: 'Hide details'}).click();
      await details.waitFor({state: 'detached'});
      t.pass('details are collapsed again');
    });

    await t.test('Filters from table links', async t => {
      await loaded(page, () => row(page, 3).getByRole('link', {name: 'fail'}).click());
      t.match(page.url(), /task=fail/, 'task filter');
      t.same(await ids(page), [3], 'only the failed job');

      await loaded(page, () => page.goto(`${url}/jobs?limit=50`));
      await loaded(page, () => row(page, 4).getByRole('link', {name: 'important'}).click());
      t.match(page.url(), /queue=important/, 'queue filter');
      t.same(await ids(page), [4], 'only the job in the important queue');

      await loaded(page, () => row(page, 4).getByRole('link', {name: '4', exact: true}).click());
      t.match(page.url(), /id=4/, 'id filter');
      t.same(await ids(page), [4], 'only the job itself');
    });

    await t.test('Filters from the query', async t => {
      await loaded(page, () => page.goto(`${url}/jobs?note=stage`));
      t.same(await ids(page), [1], 'note filter');
      await loaded(page, () => page.goto(`${url}/jobs?state=inactive&task=test`));
      t.same(await ids(page), [5], 'combined filters');
      await loaded(page, () => page.goto(`${url}/jobs?id=1&id=3`));
      t.same(await ids(page), [3, 1], 'multiple ids');
      await loaded(page, () => page.goto(`${url}/jobs?task=nope`));
      t.equal(await rows(page).count(), 0, 'no jobs');
      t.ok(await page.getByText('No jobs found').isVisible(), 'empty state');
    });

    await t.test('Filter bar', async t => {
      const filter = page.getByLabel('Filter jobs');
      const search = text => loaded(page, () => filter.fill(text).then(() => filter.press('Enter')));
      await loaded(page, () => page.goto(`${url}/jobs?state=failed&limit=20`));
      t.equal(await filter.inputValue(), 'state=failed', 'current filter is shown');
      t.equal(
        await page.locator('datalist option').evaluateAll(options => options.map(o => o.value).join(',')),
        'fail,test',
        'registered tasks are suggested'
      );

      await search('fail');
      t.equal(new URL(page.url()).search, '?task=fail&limit=20', 'bare words are tasks, page size is kept');
      t.same(await ids(page), [3], 'task filter');
      await search('test queue=important');
      t.same(await ids(page), [4], 'task and queue');
      await search('note=stage state=finished');
      t.same(await ids(page), [1], 'note and state');
      await search('id=1 id=3');
      t.same(await ids(page), [3, 1], 'multiple ids');
      await search('id=abc');
      t.ok(await page.getByText('No jobs found').isVisible(), 'invalid ids match nothing');
      await search('');
      t.equal(await position(page), '30 jobs, page 1', 'all jobs again');
    });

    await t.test('Copy job details', async t => {
      await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
      await loaded(page, () => page.goto(`${url}/jobs?id=3`));
      await row(page, 3).getByRole('button', {name: 'Show details'}).click();
      await page.getByRole('button', {name: 'Copy'}).click();
      await page.getByRole('button', {name: 'Copied'}).waitFor();
      const clipboard = await page.evaluate(() => navigator.clipboard.readText());
      t.equal(clipboard, await page.locator('pre').innerText(), 'YAML is on the clipboard');
      t.match(clipboard, /^task: fail$/m, 'right job');
    });

    await t.test('Related jobs and worker', async t => {
      await loaded(page, () => page.goto(`${url}/jobs?id=1`));
      t.equal(await row(page, 3).count(), 0, 'filtered');
      await row(page, 1).getByRole('button', {name: 'Related'}).click();
      const children = page.getByRole('link', {name: 'Children'});
      await children.waitFor();
      const hit = await children.evaluate(el => {
        const rect = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.top + rect.height / 2));
      });
      t.ok(hit, 'menu is not clipped by the table');
      await children.hover();
      t.equal(await children.evaluate(el => getComputedStyle(el).textDecorationLine), 'none', 'no underline');
      await loaded(page, () => children.click());
      t.same(await ids(page), [2], 'child job');

      await row(page, 2).getByRole('button', {name: 'Related'}).click();
      await loaded(page, () => page.getByRole('link', {name: 'Parents'}).click());
      t.same(await ids(page), [1], 'parent job');

      await loaded(page, () => page.goto(`${url}/jobs?id=4`));
      await row(page, 4).getByRole('button', {name: 'Related'}).click();
      await loaded(page, () => page.getByRole('link', {name: 'Worker', exact: true}).click());
      t.equal(await page.title(), 'Minion - Workers', 'workers page');
      t.match(page.url(), /workers\?id=\d+/, 'filtered by worker');
      t.match(await page.locator('tbody tr').first().innerText(), /busy/, 'the busy worker');

      await loaded(page, () => page.goto(`${url}/jobs?id=6`));
      t.equal(await row(page, 6).getByRole('button', {name: 'Related'}).count(), 0, 'nothing related');
    });

    await t.test('Outdated requests are cancelled', async t => {
      const slow = /\/api\/jobs\?task=fail/;
      await page.route(slow, async route => {
        await new Promise(resolve => setTimeout(resolve, 1000));
        await route.continue().catch(() => {});
      });
      const filter = page.getByLabel('Filter jobs');
      await loaded(page, () => page.goto(`${url}/jobs`));
      await filter.fill('fail');
      await filter.press('Enter');
      const cancelled = page.waitForEvent('requestfailed', req => slow.test(req.url()));
      await loaded(page, () => filter.fill('test queue=important').then(() => filter.press('Enter')));
      t.match((await cancelled).failure().errorText, /ABORTED/, 'outdated request is aborted');
      t.same(await ids(page), [4], 'latest filter wins');
      await page.unroute(slow);
    });

    await t.test('Times update and show the exact time', async t => {
      const other = await page.context().newPage();
      await other.clock.install();
      await loaded(other, () => other.goto(`${url}/jobs?id=1`));
      const created = row(other, 1).locator('time');
      t.equal(await created.innerText(), 'a few seconds ago', 'relative time');
      t.match(await created.getAttribute('title'), /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/, 'exact time on hover');
      t.match(await created.getAttribute('datetime'), /^\d{4}-\d\d-\d\dT/, 'machine readable');

      await other.clock.fastForward('05:00');
      t.equal(await created.innerText(), '5 minutes ago', 'updates as time passes');
      await other.close();
    });

    await t.test('Failed requests', async t => {
      const broken = /\/api\/jobs\?task=broken/;
      await page.route(broken, route => route.fulfill({status: 500, body: 'Internal Server Error'}));
      await loaded(page, () => page.goto(`${url}/jobs?task=broken`));
      t.equal(await page.getByRole('status').last().innerText(), "Couldn't load jobs.", 'danger toast');
      t.equal(await page.locator('table[aria-busy=true]').count(), 0, 'not stuck loading');
      await page.unroute(broken);

      // The browser logs the failed request
      errorLogs.splice(0, errorLogs.length, ...errorLogs.filter(message => !/status of 500/.test(message)));
    });

    await t.test('No copy button without clipboard', async t => {
      const other = await page.context().newPage();
      await other.addInitScript(() => Object.defineProperty(navigator, 'clipboard', {value: undefined}));
      await loaded(other, () => other.goto(`${url}/jobs?id=3`));
      await other.getByRole('button', {name: 'Show details'}).click();
      await other.locator('pre').waitFor();
      t.equal(await other.getByRole('button', {name: 'Copy'}).count(), 0, 'copy button is hidden');
      await other.close();
    });

    assertNoConsoleErrors(t, errorLogs);
  } finally {
    await teardown();
  }
});
