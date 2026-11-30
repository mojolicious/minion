#!/usr/bin/env node
import {assertNoConsoleErrors, launchUi, skipUnlessOnline} from './lib/ui.js';
import t from 'tap';

const tile = (page, label) => page.locator('.minion-tile', {hasText: label});
const value = (page, label) => tile(page, label).locator('.minion-tile-value').innerText();

// Dashboard with simulated stats, every poll moves the counters by the given steps
async function simulate(context, url, steps, polls) {
  const page = await context.newPage();
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60000);
  let [enqueued, processed, step] = [1000, 900, 0];
  await page.route(/\/api\/stats/, route => {
    const {in: added, out: done} = steps[Math.min(step++, steps.length - 1)];
    [enqueued, processed] = [enqueued + added, processed + done];
    const json = {active_jobs: 0, enqueued_jobs: enqueued, inactive_jobs: enqueued - processed};
    route.fulfill({json: {...json, delayed_jobs: 0, failed_jobs: 0, finished_jobs: processed, uptime: 0}});
  });
  await Promise.all([page.waitForResponse(/\/api\/stats/), page.goto(url)]);
  for (let i = 0; i < polls; i++) {
    await Promise.all([page.waitForResponse(/\/api\/stats/), page.clock.runFor(3000)]);
  }
  await page.waitForTimeout(100);
  return page;
}
const throughput = page => tile(page, 'Throughput');

// Dashboard with mocked workers, every poll reports the next number of active jobs
async function slots(context, url, workers, active) {
  const page = await context.newPage();
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 60000);
  let poll = 0;
  page.workerRequests = 0;
  await page.route(/\/api\/workers/, route => {
    page.workerRequests++;
    route.fulfill({json: {total: workers.length, workers}});
  });
  await page.route(/\/api\/stats/, route => {
    const json = {active_jobs: active[Math.min(poll++, active.length - 1)], enqueued_jobs: 0, inactive_jobs: 0};
    route.fulfill({json: {...json, delayed_jobs: 0, failed_jobs: 0, finished_jobs: 0, uptime: 0, workers: 1}});
  });
  await Promise.all([page.waitForResponse(/\/api\/stats/), page.goto(url)]);
  for (let i = 1; i < active.length; i++) {
    await Promise.all([page.waitForResponse(/\/api\/stats/), page.clock.runFor(3000)]);
  }
  await page.waitForTimeout(100);
  return page;
}
let nextWorker = 1;
function worker(jobs, spare, {age = 0, busy = [], host} = {}) {
  const id = nextWorker++;
  return {
    host: host ?? `host-${id}`,
    id,
    jobs: busy,
    notified: new Date(Date.now() + (60 - age) * 1000).toISOString(),
    started: new Date(Date.now() - 4 * 86400000).toISOString(),
    status: {jobs, performed: 7, spare}
  };
}
const gauge = page => tile(page, 'Job slots');
const center = page => gauge(page).locator('.minion-slot-center').innerText();
const caption = page => gauge(page).locator('.minion-slot-caption').innerText();

t.test('Minion admin UI - dashboard', skipUnlessOnline, async t => {
  const {page, url, errorLogs, teardown} = await launchUi('minion_ui_dashboard');

  try {
    await t.test('Numbers', async t => {
      await page.goto(url);
      t.equal(await page.title(), 'Minion - Dashboard', 'right title');
      await tile(page, 'Processed jobs').getByText('3', {exact: true}).waitFor();
      t.equal(await value(page, 'Processed jobs'), '3', 'processed jobs');
      t.equal(await value(page, 'Delayed jobs'), '1', 'delayed jobs');
      t.match(
        await tile(page, 'Next schedule').locator('.minion-schedule-name').innerText(),
        /^(hourly_sync|daily_cleanup)$/,
        'next schedule'
      );
      t.match(await value(page, 'Next schedule'), /^\d\d:\d\d$/, 'within the hour');

      const context = page.context();
      const soon = await context.newPage();
      await soon.clock.install();
      const next = new Date(Date.now() + 125000).toISOString();
      const paused = new Date(Date.now() + 5000).toISOString();
      await soon.route(/\/api\/schedules/, route =>
        route.fulfill({
          json: {
            schedules: [
              {name: 'paused_one', next_run: paused, paused: true},
              {name: 'sync', next_run: next, paused: false}
            ],
            total: 2
          }
        })
      );
      await soon.goto(url);
      await tile(soon, 'Next schedule').getByText('sync').waitFor();
      t.equal(await value(soon, 'Next schedule'), '02:05', 'countdown');
      await soon.clock.runFor(1000);
      t.equal(await value(soon, 'Next schedule'), '02:04', 'ticks');
      await soon.close();

      const none = await context.newPage();
      await none.route(/\/api\/schedules/, route => route.fulfill({json: {schedules: [], total: 0}}));
      await none.goto(url);
      await tile(none, 'Next schedule').getByText('None').waitFor();
      t.pass('no schedules');
      await none.close();
    });

    await t.test('Activity', async t => {
      const history = tile(page, 'past 24 hours');
      await history.locator('.minion-history-bar').first().waitFor();
      t.equal(await history.locator('.minion-history-bar').count(), 24, 'one bar per hour of the last day');
      t.equal(await history.locator('.minion-activity-total').innerText(), '3', 'jobs processed in the last day');
      t.equal(await history.locator('.minion-activity-finished').count(), 1, 'jobs finished in one hour');

      const bar = history.locator('.minion-history-bar').last();
      t.match(await bar.getAttribute('aria-label'), /^\d\d:00: 2 finished, 1 failed$/, 'last hour');
      await bar.hover();
      t.match(await page.locator('.minion-chart-tooltip').innerText(), /2 finished, 1 failed/, 'tooltip');

      const backlog = tile(page, 'Backlog');
      t.equal(await backlog.locator('.minion-activity-total').innerText(), '26', 'jobs waiting to be processed');
      await page.waitForFunction(() => document.querySelector('#backlog-chart path').getAttribute('d') !== '');
      t.pass('backlog chart is rendered');
    });

    await t.test('Job slots', async t => {
      await page.goto(url);
      await gauge(page).getByText('of 4 slots busy').waitFor();
      t.equal(await center(page), '1', 'one slot busy');
      t.equal(await caption(page), 'of 4 slots busy', 'of four');
      t.equal(await gauge(page).locator('.minion-slot-spare').innerText(), '+ 1 spare', 'spare slots');
      t.equal(await gauge(page).locator('.minion-slot-segment').count(), 5, 'one segment per slot');
      t.equal(await gauge(page).locator('.minion-slot-lit').count(), 1, 'one segment lit');
      t.equal(await gauge(page).locator('.minion-slot-extra').count(), 1, 'one spare segment');
      t.equal(await page.locator('#slot-gauge').getAttribute('aria-label'), '1 of 4 slots busy, 1 spare', 'label');

      const context = page.context();
      const fleet = await slots(
        context,
        url,
        Array.from({length: 100}, () => worker(4, 1)),
        [380]
      );
      t.equal(await center(fleet), '380', 'fleet');
      t.equal(await caption(fleet), 'of 400 slots busy', 'fleet capacity');
      t.equal(await fleet.locator('.minion-slot-segment').count(), 2, 'continuous arc');
      t.equal(await fleet.locator('.minion-slot-fill.minion-slot-saturated').count(), 1, 'saturated');
      t.equal(await fleet.locator('.minion-slot-fill').getAttribute('stroke-dasharray'), '76 100', 'fill');
      await fleet.close();

      const stale = await slots(context, url, [worker(8, 0), worker(4, 1, {age: 3600})], [7, 12]);
      t.equal(await center(stale), '12', 'real number shown');
      t.equal(await caption(stale), 'of 8 slots busy', 'missing worker excluded');
      t.equal(await stale.locator('.minion-slot-segment').count(), 8, 'no spare segments');
      t.equal(await stale.locator('.minion-slot-lit').count(), 8, 'clamped');
      t.equal(await stale.locator('.minion-slot-spare').count(), 0, 'no spare');
      await stale.close();

      const burst = await slots(context, url, [worker(4, 1)], [0, 2, 3, 1, 0]);
      t.equal(await center(burst), 'Idle', 'idle after burst');
      t.match(await caption(burst), /^peak 3 \/ 4 at \d\d:\d\d$/, 'peak of the burst');
      t.equal(await burst.locator('.minion-slot-peak').count(), 1, 'peak marker');
      await burst.close();

      const quiet = await slots(context, url, [worker(4, 1)], [0]);
      t.equal(await center(quiet), 'Idle', 'idle');
      t.equal(await caption(quiet), '4 slots', 'capacity');
      t.equal(await quiet.locator('.minion-slot-peak').count(), 0, 'no peak marker');
      await quiet.close();

      const none = await slots(context, url, [], [0]);
      t.equal(await center(none), 'No workers', 'no workers');
      t.equal(await none.locator('.minion-slot-segment').count(), 2, 'empty arc');
      await none.close();
    });

    await t.test('Workers', async t => {
      const rack = page => page.locator('.minion-rack-tile');
      await page.goto(url);
      await rack(page).locator('.minion-rack-busy').waitFor();
      t.equal(await rack(page).locator('.minion-activity-total').innerText(), '2', 'two workers');
      t.not(await rack(page).locator('.minion-rack-summary').textContent(), '', 'host');
      t.match(await rack(page).locator('.minion-rack-uptime').innerText(), /^up /, 'uptime');
      t.equal(await rack(page).locator('.minion-rack-performed').innerText(), '0 jobs performed', 'jobs performed');
      t.equal(await rack(page).locator('.minion-rack-cell').count(), 6, 'one cell per slot and one without status');
      t.equal(await rack(page).locator('.minion-rack-busy').count(), 1, 'one busy slot');
      t.equal(await rack(page).locator('.minion-rack-spare').count(), 1, 'one spare slot');
      t.equal(await rack(page).locator('.minion-rack-unknown').count(), 1, 'worker without status');
      await rack(page).locator('.minion-rack-task').getByText('test').waitFor();
      t.pass('task of the busy slot');
      await rack(page).locator('.minion-rack-busy').hover();
      t.match(
        await page.locator('.minion-chart-tooltip').innerText(),
        /test\s+job 4, worker 2 on /,
        'tooltip with task'
      );
      await rack(page).locator('.minion-rack-busy').click();
      await page.waitForURL(/\/jobs\?id=4$/);
      t.pass('busy slot opens its job');

      const context = page.context();
      const single = await slots(context, url, [worker(4, 1, {host: 'build-01'})], [0]);
      t.equal(await rack(single).locator('.minion-rack-cell').count(), 5, 'one cell per slot');
      t.equal(await rack(single).locator('.minion-activity-total').innerText(), '1', 'one worker');
      t.equal(await rack(single).locator('.minion-rack-summary').textContent(), 'build-01', 'host');
      t.equal(await rack(single).locator('.minion-rack-uptime').innerText(), 'up 4 days', 'uptime');
      t.equal(await rack(single).locator('.minion-rack-performed').innerText(), '7 jobs performed', 'jobs performed');
      await single.close();

      const hosts = Array.from({length: 20}, (_, i) => worker(4, 1, {age: i === 5 ? 3600 : 0, host: `build-${i % 4}`}));
      const fleet = await slots(context, url, hosts, [0]);
      t.equal(await rack(fleet).locator('.minion-rack-summary').textContent(), '4 hosts · 1 stale', 'summary');
      t.equal(await rack(fleet).locator('.minion-rack-worker').count(), 20, 'panel per worker');
      t.equal(await rack(fleet).locator('.minion-rack-worker.minion-rack-stale').count(), 1, 'stale worker');
      t.equal(
        await rack(fleet).locator('.minion-rack-performed').innerText(),
        '133 jobs performed',
        'live workers only'
      );
      await fleet.close();

      const large = await slots(
        context,
        url,
        Array.from({length: 1000}, () => worker(4, 1)),
        [0]
      );
      t.equal(await rack(large).locator('.minion-rack-dense .minion-rack-cell').count(), 1000, 'one cell per worker');
      await large.close();

      const live = await slots(context, url, [worker(4, 1)], [0, 1, 2, 2, 2]);
      t.equal(live.workerRequests, 3, 'refreshed only while active jobs change');
      await live.close();
    });

    await t.test('Throughput', async t => {
      const context = page.context();

      const idle = await simulate(context, url, [{in: 0, out: 0}], 2);
      t.equal(await throughput(idle).locator('.minion-activity-total').innerText(), 'Idle', 'nothing happening');
      t.equal(await throughput(idle).locator('.minion-throughput-rate-in').count(), 0, 'no rates while idle');
      const idleHeader = (await throughput(idle).locator('.minion-activity-header').boundingBox()).height;
      await idle.close();

      const busy = await simulate(
        context,
        url,
        [
          {in: 0, out: 0},
          {in: 30, out: 27}
        ],
        3
      );
      t.equal(await throughput(busy).locator('.minion-throughput-rate-in').textContent(), '10/s', 'jobs enqueued');
      t.equal(await throughput(busy).locator('.minion-throughput-rate-out').textContent(), '9.0/s', 'jobs done');
      const busyHeader = (await throughput(busy).locator('.minion-activity-header').boundingBox()).height;
      t.equal(busyHeader, idleHeader, 'same header height while idle');
      t.not(await busy.locator('.minion-throughput-growing').getAttribute('d'), '', 'backlog is growing');
      t.equal(await busy.locator('.minion-throughput-draining').getAttribute('d'), '', 'and not draining');
      await busy.close();

      const slow = await simulate(
        context,
        url,
        [
          {in: 0, out: 0},
          {in: 1, out: 1}
        ],
        3
      );
      t.equal(await throughput(slow).locator('.minion-throughput-rate-in').textContent(), '20/min', 'per minute');
      await slow.close();

      const retried = await simulate(
        context,
        url,
        [
          {in: 0, out: 0},
          {in: 3, out: -5}
        ],
        2
      );
      t.equal(await throughput(retried).locator('.minion-throughput-rate-out').textContent(), '0/s', 'never negative');
      await retried.close();
    });

    assertNoConsoleErrors(t, errorLogs);
  } finally {
    await teardown();
  }
});
