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
async function slots(context, url, workers, active, finished = [0]) {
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
    const json = {active_jobs: active[Math.min(poll, active.length - 1)], enqueued_jobs: 0, inactive_jobs: 0};
    json.finished_jobs = finished[Math.min(poll++, finished.length - 1)];
    route.fulfill({json: {...json, delayed_jobs: 0, failed_jobs: 0, uptime: 0, workers: 1}});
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
const details = page => gauge(page).locator('#slot-gauge').getAttribute('aria-label');

t.test('Minion admin UI - dashboard', skipUnlessOnline, async t => {
  const {page, url, errorLogs, teardown} = await launchUi('minion_ui_dashboard');

  try {
    await t.test('Numbers', async t => {
      await page.goto(url);
      t.equal(await page.title(), 'Minion - Dashboard', 'right title');
      await tile(page, 'Processed jobs').getByText('3', {exact: true}).waitFor();
      t.equal(await value(page, 'Processed jobs'), '3', 'processed jobs');
      t.equal(await value(page, 'Delayed jobs'), '1', 'delayed jobs');
      await tile(page, 'Next schedule').locator('.minion-schedule-lit').waitFor();
      t.match(
        await tile(page, 'Next schedule').getAttribute('title'),
        /^(hourly_sync|daily_cleanup) at \d\d:\d\d$/,
        'next schedule in the tooltip'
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
      await tile(soon, 'Next schedule').locator('.minion-schedule-lit').waitFor();
      t.match(await tile(soon, 'Next schedule').getAttribute('title'), /^sync at \d\d:\d\d$/, 'paused one skipped');
      t.equal(await value(soon, 'Next schedule'), '02:05', 'countdown');
      await soon.clock.runFor(1000);
      t.equal(await value(soon, 'Next schedule'), '02:04', 'ticks');
      await soon.close();

      // Longer waits light up the hour digits, and past 99 hours the display switches to days
      for (const [seconds, countdown, title] of [
        [82 * 60 + 53, '1:22:53', /^later at \d\d:\d\d$/],
        [6 * 86400, '6d', /^later at \w{3} \d{1,2}, \d\d:\d\d$/]
      ]) {
        const later = await context.newPage();
        await later.clock.install();
        const run = new Date(Date.now() + seconds * 1000).toISOString();
        await later.route(/\/api\/schedules/, route =>
          route.fulfill({json: {schedules: [{name: 'later', next_run: run, paused: false}], total: 1}})
        );
        await later.goto(url);
        await tile(later, 'Next schedule').locator('.minion-schedule-lit').waitFor();
        t.equal(await value(later, 'Next schedule'), countdown, `countdown of ${countdown}`);
        t.match(await tile(later, 'Next schedule').getAttribute('title'), title, `tooltip for ${countdown}`);
        await later.close();
      }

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
      t.equal(await history.locator('.minion-activity-bar').count(), 1, 'jobs processed in one hour');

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
      await gauge(page).getByText('/ 4').waitFor();
      t.equal(await value(page, 'Job slots'), '1 / 4', 'one of four slots busy');
      t.equal(await gauge(page).locator('.minion-slot-segment').count(), 5, 'one segment per slot');
      t.equal(await gauge(page).locator('.minion-slot-lit').count(), 1, 'one segment lit');
      t.equal(await gauge(page).locator('.minion-slot-extra').count(), 1, 'one spare segment');
      const description = '1 of 4 slots busy, 1 spare, 2 workers on 1 host';
      t.equal(await details(page), description, 'label');
      t.equal(await gauge(page).getAttribute('title'), description, 'tooltip');

      const context = page.context();
      const fleet = await slots(
        context,
        url,
        Array.from({length: 100}, () => worker(4, 1)),
        [380]
      );
      t.equal(await value(fleet, 'Job slots'), '380 / 400', 'fleet');
      t.equal(await fleet.locator('.minion-slot-segment').count(), 2, 'continuous arc');
      t.equal(await fleet.locator('.minion-slot-tile.minion-slot-saturated').count(), 1, 'saturated');
      t.equal(await fleet.locator('.minion-slot-fill').getAttribute('stroke-dasharray'), '76 100', 'fill');
      await fleet.close();

      const stale = await slots(context, url, [worker(8, 0), worker(4, 1, {age: 3600})], [7, 12]);
      t.equal(await value(stale, 'Job slots'), '12 / 8', 'real number shown, missing worker excluded');
      t.equal(await stale.locator('.minion-slot-segment').count(), 8, 'no spare segments');
      t.equal(await stale.locator('.minion-slot-lit').count(), 8, 'clamped');
      t.equal(await details(stale), '12 of 8 slots busy, 2 workers on 2 hosts, 1 stale', 'no spare, one stale worker');
      await stale.close();

      const burst = await slots(context, url, [worker(4, 1)], [0, 2, 3, 1, 0]);
      t.equal(await value(burst, 'Job slots'), '0 / 4', 'idle after burst');
      t.match(
        await details(burst),
        /^0 of 4 slots busy, 1 spare, 1 worker on 1 host, peak 3 at \d\d:\d\d$/,
        'peak of the burst'
      );
      await burst.close();

      const quiet = await slots(context, url, [worker(4, 1)], [0]);
      t.equal(await value(quiet, 'Job slots'), '0 / 4', 'idle');
      t.equal(await details(quiet), '0 of 4 slots busy, 1 spare, 1 worker on 1 host', 'no peak');
      const total = name => tile(quiet, name).locator('.minion-activity-total').innerText();
      t.equal(await total('Running tasks'), '0', 'no tasks running');
      t.equal(await total('Longest running'), 'Idle', 'nothing running');
      await quiet.close();

      const live = await slots(context, url, [worker(4, 1)], [0, 1, 2, 2, 2]);
      t.equal(live.workerRequests, 3, 'refreshed only while active jobs change');
      await live.close();

      const swapped = await slots(context, url, [worker(4, 1)], [1, 1, 1, 1], [0, 0, 1, 1]);
      t.equal(swapped.workerRequests, 2, 'refreshed when a job ends just as another one starts');
      await swapped.close();

      const none = await slots(context, url, [], [0]);
      t.equal(await value(none, 'Job slots'), 'None', 'no workers');
      t.equal(await none.locator('.minion-slot-segment').count(), 2, 'empty arc');
      await none.close();
    });

    await t.test('Running tasks', async t => {
      const tasks = page => tile(page, 'Running tasks');
      const longest = page => tile(page, 'Longest running');
      const names = page => tasks(page).locator('.minion-tasks-name').allInnerTexts();
      const counts = page => tasks(page).locator('.minion-tasks-value').allInnerTexts();

      await page.goto(url);
      await tasks(page).locator('.minion-tasks-row').first().waitFor();
      t.equal(await tasks(page).locator('.minion-activity-total').innerText(), '1', 'one task running');
      t.same(await names(page), ['test'], 'task of the running job');
      t.same(await counts(page), ['1'], 'one job');
      t.match(await longest(page).locator('.minion-activity-total').innerText(), /^\d+(s|m \d+s)$/, 'run time');
      const oneRow = (await tasks(page).boundingBox()).height;
      await longest(page).locator('.minion-tasks-row').click();
      await page.waitForURL(/\/jobs\?id=4$/);
      t.pass('row opens its job');
      await page.goto(url);
      await tasks(page).locator('.minion-tasks-row').click();
      await page.waitForURL(/\/jobs\?state=active&task=test$/);
      t.pass('row opens the running jobs of the task');

      // Running jobs of mocked workers, every requested job id is recorded
      const context = page.context();
      const running = async jobs => {
        const mocked = await context.newPage();
        await mocked.clock.install();
        mocked.requested = [];
        mocked.busy = jobs.map(job => job.id);
        await mocked.route(/\/api\/workers/, route => {
          const busy = mocked.busy;
          route.fulfill({json: {total: 1, workers: [worker(busy.length, 0, {busy})]}});
        });
        await mocked.route(/\/api\/jobs\?/, route => {
          const ids = new URL(route.request().url()).searchParams.getAll('id').map(Number);
          mocked.requested.push(ids);
          route.fulfill({json: {jobs: jobs.filter(job => ids.includes(job.id)), total: ids.length}});
        });
        await mocked.goto(url);
        await tasks(mocked).locator('.minion-tasks-row').first().waitFor();
        return mocked;
      };
      const ago = seconds => new Date(Date.now() - seconds * 1000).toISOString();
      const job = (id, task, seconds) => ({id, started: ago(seconds), task});
      const long = `epsilon_${'cleanup_of_stale_locks_'.repeat(4)}`;

      const many = await running([
        job(1, 'alpha', 5),
        job(2, 'alpha', 125),
        job(3, 'alpha', 7),
        job(4, 'beta', 8),
        job(5, 'beta', 9),
        job(6, 'delta', 10),
        job(7, long, 11),
        job(8, 'gamma', 12),
        job(9, 'zeta', 13)
      ]);
      t.equal(await tasks(many).locator('.minion-activity-total').innerText(), '6', 'six tasks');
      t.same(await names(many), ['alpha', 'beta', 'delta', long, '2 other tasks'], 'busiest first');
      t.same(await counts(many), ['3', '2', '1', '1', '2'], 'jobs per task');
      t.equal(await tasks(many).locator('.minion-tasks-other .minion-tasks-track').count(), 0, 'no bar for the rest');

      // Long task names are clipped inside their column, so the bars of all rows still line up
      const clipped = await tasks(many)
        .locator('.minion-tasks-name', {hasText: long})
        .evaluate(name => name.scrollWidth > name.clientWidth);
      t.ok(clipped, 'long task name clipped');
      const starts = await tasks(many)
        .locator('.minion-tasks-track')
        .evaluateAll(tracks => tracks.map(track => track.getBoundingClientRect().left));
      t.equal(new Set(starts).size, 1, 'bars of all rows line up');
      t.equal(await longest(many).locator('.minion-tasks-row').count(), 5, 'five longest jobs');
      t.equal((await tasks(many).boundingBox()).height, oneRow, 'same height for one and five rows');
      t.equal(await longest(many).locator('.minion-activity-total').innerText(), '2m 5s', 'longest run time');
      await many.clock.runFor(1000);
      t.equal(await longest(many).locator('.minion-activity-total').innerText(), '2m 6s', 'ticks');
      await Promise.all([many.waitForRequest(/\/api\/workers/), many.clock.runFor(60000)]);
      await many.waitForTimeout(100);
      t.same(
        many.requested.flat().sort((a, b) => a - b),
        [1, 2, 3, 4, 5, 6, 7, 8, 9],
        'every job fetched once'
      );
      await many.close();

      // Jobs that stop running fill the free rows, faded and without the glint
      const done = (id, task, seconds, state, after) => ({...job(id, task, seconds), finished: ago(after), state});
      const fewJobs = [
        job(1, 'alpha', 30),
        done(2, 'beta', 95, 'finished', 5),
        done(3, 'alpha', 60, 'failed', 20),
        done(4, 'gamma', 40, 'inactive', 10)
      ];
      const few = await running(fewJobs);
      few.busy = [1];
      await Promise.all([few.waitForRequest(/\/api\/workers/), few.clock.runFor(60000)]);
      await longest(few).locator('.minion-tasks-recent').first().waitFor();
      const recentRows = page => page.locator('.minion-tasks-recent');
      t.same(
        await longest(few).locator('.minion-tasks-name').allInnerTexts(),
        ['alpha', 'beta', 'alpha'],
        'running job first, then the last finished ones'
      );
      t.same(
        await recentRows(longest(few)).locator('.minion-tasks-value').allInnerTexts(),
        ['1m 30s', '40s'],
        'final run times'
      );
      t.same(
        await recentRows(longest(few)).evaluateAll(rows => rows.map(row => getComputedStyle(row).opacity)),
        ['0.6', '0.5'],
        'fading towards the end'
      );
      t.same(
        await recentRows(longest(few))
          .locator('.minion-tasks-bar')
          .evaluateAll(bars => bars.map(bar => getComputedStyle(bar, '::after').display)),
        ['none', 'none'],
        'no glint for finished jobs'
      );
      t.same(await names(few), ['alpha', 'beta'], 'tasks still running are not repeated');
      t.same(await counts(few), ['1'], 'no count for finished tasks');
      t.equal(await recentRows(tasks(few)).locator('.minion-tasks-track').count(), 0, 'no bar for finished tasks');
      t.match(await recentRows(tasks(few)).getAttribute('href'), /\/jobs\?task=beta$/, 'opens the jobs of the task');
      await Promise.all([few.waitForRequest(/\/api\/workers/), few.clock.runFor(60000)]);
      await few.waitForTimeout(100);
      t.same(
        few.requested,
        [
          [1, 2, 3, 4],
          [2, 3, 4]
        ],
        'finished jobs fetched once more'
      );

      // A busy task finishing many jobs does not push the other finished tasks out
      const busy = [5, 6, 7, 8, 9, 10];
      fewJobs.push(...busy.map(id => done(id, 'alpha', 10, 'finished', 1)));
      for (const ids of [[1, ...busy], [1]]) {
        few.busy = ids;
        await Promise.all([few.waitForRequest(/\/api\/workers/), few.clock.runFor(60000)]);
        await few.waitForTimeout(100);
      }
      t.same(
        await recentRows(longest(few)).locator('.minion-tasks-name').allInnerTexts(),
        ['alpha', 'alpha', 'alpha', 'alpha'],
        'longest running shows the last jobs'
      );
      t.same(await names(few), ['alpha', 'beta'], 'running tasks still shows the other task');
      await few.close();

      const fleet = await running(Array.from({length: 250}, (_, i) => job(i + 1, 'bulk', i)));
      await tasks(fleet).getByText('250').waitFor();
      t.same(
        fleet.requested.map(ids => ids.length),
        [100, 100, 50],
        'job ids requested in chunks'
      );
      await fleet.close();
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
