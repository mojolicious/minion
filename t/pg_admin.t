use Mojo::Base -strict;

BEGIN { $ENV{MOJO_REACTOR} = 'Mojo::Reactor::Poll' }

use Test::More;

plan skip_all => 'set TEST_ONLINE to enable this test' unless $ENV{TEST_ONLINE};

use Mojolicious::Lite;
use Mojo::JSON qw(from_json);
use Test::Mojo;

# Isolate tests
require Mojo::Pg;
my $pg = Mojo::Pg->new($ENV{TEST_ONLINE});
$pg->db->query('DROP SCHEMA IF EXISTS minion_admin_test CASCADE');
$pg->db->query('CREATE SCHEMA minion_admin_test');
plugin Minion => {Pg => $ENV{TEST_ONLINE}};
app->minion->backend->pg->search_path(['minion_admin_test']);

app->minion->add_task(test => sub { });
my $finished = app->minion->enqueue('test');
app->minion->perform_jobs;
my $inactive = app->minion->enqueue('test');
get '/home' => 'test_home';

plugin 'Minion::Admin';

my $t = Test::Mojo->new;

my $config;
subtest 'Single page app' => sub {
  for my $path (qw(/minion /minion/jobs /minion/locks /minion/schedules /minion/workers)) {
    $t->get_ok($path)->status_is(200)->element_exists('#minion[data-config]')->element_exists('script[type=module]');
  }
  $config = from_json $t->tx->res->dom->at('#minion')->{'data-config'};
  is $config->{base},         '/minion',        'right base';
  is $config->{returnTo},     '/',              'right return URL';
  is $config->{version},      $Minion::VERSION, 'right version';
  is $config->{backend},      'Pg',             'right backend';
  is $config->{missingAfter}, 1800,             'right missing worker timeout';
  is_deeply $config->{tasks}, ['test'], 'right tasks';
  ok $config->{csrfToken}, 'has CSRF token';
};

subtest 'Stats' => sub {
  $t->get_ok('/minion/api/stats')
    ->status_is(200)
    ->json_is('/active_jobs'        => 0)
    ->json_is('/active_locks'       => 0)
    ->json_is('/active_workers'     => 0)
    ->json_is('/delayed_jobs'       => 0)
    ->json_is('/enqueued_jobs'      => 2)
    ->json_is('/failed_jobs'        => 0)
    ->json_is('/finished_jobs'      => 1)
    ->json_is('/inactive_jobs'      => 1)
    ->json_is('/inactive_schedules' => 0)
    ->json_is('/inactive_workers'   => 0)
    ->json_is('/schedules'          => 0)
    ->json_has('/uptime');
};

subtest 'History' => sub {
  $t->get_ok('/minion/api/history')->status_is(200)->json_has('/daily/23/epoch')->json_hasnt('/daily/24');
};

subtest 'Jobs' => sub {
  $t->get_ok('/minion/api/jobs?state=inactive')
    ->status_is(200)
    ->json_is('/jobs/0/id' => $inactive)
    ->json_hasnt('/jobs/1')
    ->json_is('/total'  => 1)
    ->json_is('/limit'  => 10)
    ->json_is('/offset' => 0)
    ->json_like('/jobs/0/created' => qr/^\d{4}-\d\d-\d\dT/);
  $t->get_ok('/minion/api/jobs?state=finished')
    ->status_is(200)
    ->json_is('/jobs/0/id' => $finished)
    ->json_hasnt('/jobs/1')
    ->json_like('/jobs/0/finished' => qr/^\d{4}-\d\d-\d\dT/);
  $t->get_ok('/minion/api/jobs?limit=1&offset=1')
    ->status_is(200)
    ->json_is('/jobs/0/id' => $finished)
    ->json_hasnt('/jobs/1')
    ->json_is('/total'  => 2)
    ->json_is('/limit'  => 1)
    ->json_is('/offset' => 1);
};

subtest 'Task filter' => sub {
  my $id = app->minion->enqueue('unregistered');
  $t->get_ok('/minion/api/jobs?task=unregistered')->status_is(200)->json_is('/jobs/0/id' => $id)->json_hasnt('/jobs/1');
  app->minion->job($id)->remove;
};

subtest 'Invalid ids' => sub {
  $t->get_ok('/minion/api/jobs?id=abc')->status_is(200)->json_is('/jobs' => [])->json_is('/total' => 0);
  $t->get_ok("/minion/api/jobs?id=$inactive&id=1.5")->status_is(200)->json_is('/jobs' => []);
  $t->get_ok('/minion/api/workers?id=abc')->status_is(200)->json_is('/workers' => [])->json_is('/total' => 0);
};

subtest 'Invalid limit and offset' => sub {
  $t->get_ok('/minion/api/jobs?limit=-1&offset=-1')->status_is(200)->json_is('/limit' => 10)->json_is('/offset' => 0);
  $t->get_ok('/minion/api/jobs?limit=0')->status_is(200)->json_is('/limit' => 10);
  $t->get_ok('/minion/api/locks?limit=-1')->status_is(200)->json_is('/limit' => 10);
  $t->get_ok('/minion/api/schedules?offset=-5')->status_is(200)->json_is('/offset' => 0);
  $t->get_ok('/minion/api/workers?limit=abc')->status_is(200)->json_is('/limit' => 10);
};

subtest 'Workers' => sub {
  $t->get_ok('/minion/api/workers')->status_is(200)->json_is('/workers' => [])->json_is('/total' => 0);
  my $worker = app->minion->worker->register;
  $t->get_ok('/minion/api/workers')
    ->status_is(200)
    ->json_is('/workers/0/id' => $worker->id)
    ->json_like('/workers/0/started' => qr/^\d{4}-\d\d-\d\dT/);
  $t->get_ok('/minion/api/workers?id=' . $worker->id)->status_is(200)->json_is('/workers/0/id' => $worker->id);
  $worker->unregister;
  $t->get_ok('/minion/api/workers')->status_is(200)->json_is('/workers' => []);
};

subtest 'Locks' => sub {
  $t->app->minion->lock('foo', 3600);
  $t->get_ok('/minion/api/stats')->status_is(200)->json_is('/active_locks' => 1);
  $t->app->minion->lock('bar', 3600);
  $t->get_ok('/minion/api/stats')->status_is(200)->json_is('/active_locks' => 2);
  $t->get_ok('/minion/api/locks')->status_is(200)->json_is('/locks/0/name' => 'bar')->json_is('/locks/0/id' => 2);
  $t->get_ok('/minion/api/locks?name=foo')
    ->status_is(200)
    ->json_is('/locks/0/name' => 'foo')
    ->json_is('/locks/0/id'   => 1)
    ->json_hasnt('/locks/1');
  $t->delete_ok('/minion/api/locks' => form => {name => 'bar', csrf_token => $config->{csrfToken}})
    ->status_is(200)
    ->json_is({type => 'success', message => 'All selected named locks released.'});
  $t->get_ok('/minion/api/locks')->status_is(200)->json_is('/locks/0/name' => 'foo')->json_hasnt('/locks/1');
  $t->delete_ok('/minion/api/locks' => form => {name => 'foo', csrf_token => $config->{csrfToken}})
    ->status_is(200)
    ->json_is('/type' => 'success');
  $t->get_ok('/minion/api/locks')->status_is(200)->json_is('/locks' => []);
};

subtest 'Manage jobs' => sub {
  is app->minion->job($finished)->info->{state}, 'finished', 'right state';
  $t->patch_ok('/minion/api/jobs' => form => {id => $finished, do => 'retry', csrf_token => $config->{csrfToken}})
    ->status_is(200)
    ->json_is({type => 'success', message => 'All selected jobs retried.'});
  is app->minion->job($finished)->info->{state}, 'inactive', 'right state';
  $t->patch_ok('/minion/api/jobs' => form => {id => $finished, do => 'stop', csrf_token => $config->{csrfToken}})
    ->status_is(200)
    ->json_is({type => 'info', message => 'Trying to stop all selected jobs.'});
  $t->patch_ok('/minion/api/jobs' => form => {id => $finished, do => 'sig_usr1', csrf_token => $config->{csrfToken}})
    ->status_is(200)
    ->json_is({type => 'info', message => 'Trying to send USR1 signal to all selected jobs.'});

  my $subscribers = $t->app->log->subscribers('message');
  my $level       = $t->app->log->level;
  $t->app->log->unsubscribe('message');
  my $log = '';
  my $cb  = $t->app->log->level('debug')->on(message => sub { $log .= pop });
  $t->patch_ok('/minion/api/jobs' => form => {id => $finished, do => 'remove', csrf_token => $config->{csrfToken}})
    ->status_is(200)
    ->json_is({type => 'success', message => 'All selected jobs removed.'});
  $t->app->log->level($level)->unsubscribe(message => $cb);
  $t->app->log->on(message => $_) for @$subscribers;
  like $log, qr/Jobs removed by user ".+": $finished/, 'right log message';
  is app->minion->job($finished), undef, 'job has been removed';
};

subtest 'Invalid requests' => sub {
  $t->patch_ok('/minion/api/jobs' => form => {id => $inactive, do => 'retry'})
    ->status_is(400)
    ->json_is({type => 'danger', message => 'Invalid request.'});
  $t->patch_ok('/minion/api/jobs' => form => {id => $inactive, do => 'retry', csrf_token => 'wrong'})
    ->status_is(400)
    ->json_is('/type' => 'danger');
  $t->patch_ok('/minion/api/jobs' => form => {do => 'retry', csrf_token => $config->{csrfToken}})->status_is(400);
  $t->patch_ok('/minion/api/jobs' => form => {id => $inactive, do => 'nope', csrf_token => $config->{csrfToken}})
    ->status_is(400);
  $t->patch_ok('/minion/api/jobs' => form => {id => 'abc', do => 'retry', csrf_token => $config->{csrfToken}})
    ->status_is(400);
  $t->patch_ok('/minion/api/schedules' => form => {name => 'foo', do => 'pause'})->status_is(400);
  $t->delete_ok('/minion/api/locks' => form => {name => 'foo'})->status_is(400);
  is app->minion->job($inactive)->info->{retries}, 0, 'job has not been retried';
};

subtest 'Missing jobs' => sub {
  my $token = $config->{csrfToken};
  $t->patch_ok('/minion/api/jobs' => form => {id => [$inactive, 99999], do => 'retry', csrf_token => $token})
    ->status_is(200)
    ->json_is({type => 'danger', message => "Couldn't retry all jobs."});
  is app->minion->job($inactive)->info->{retries}, 1, 'existing job has been retried';
  $t->patch_ok('/minion/api/jobs' => form => {id => 99999, do => 'remove', csrf_token => $token})
    ->status_is(200)
    ->json_is({type => 'danger', message => "Couldn't remove all jobs."});
};

subtest 'Schedules' => sub {
  $t->get_ok('/minion/api/schedules')->status_is(200)->json_is('/schedules' => [])->json_is('/total' => 0);
  app->minion->schedule(daily  => '0 4 * * *' => 'test');
  app->minion->schedule(hourly => '0 * * * *' => 'test');
  $t->get_ok('/minion/api/stats')->status_is(200)->json_is('/schedules' => 2);
  $t->get_ok('/minion/api/schedules')
    ->status_is(200)
    ->json_is('/schedules/0/name' => 'hourly')
    ->json_is('/schedules/1/name' => 'daily')
    ->json_is('/schedules/1/cron' => '0 4 * * *')
    ->json_like('/schedules/1/next_run' => qr/^\d{4}-\d\d-\d\dT/);
  $t->get_ok('/minion/api/schedules?name=daily')
    ->status_is(200)
    ->json_is('/schedules/0/name' => 'daily')
    ->json_hasnt('/schedules/1');
  my $token = $config->{csrfToken};
  $t->patch_ok('/minion/api/schedules' => form => {name => 'daily', do => 'pause', csrf_token => $token})
    ->status_is(200)
    ->json_is({type => 'success', message => 'All selected schedules paused.'});
  $t->get_ok('/minion/api/stats')->status_is(200)->json_is('/schedules' => 1)->json_is('/inactive_schedules' => 1);
  $t->patch_ok('/minion/api/schedules' => form => {name => 'daily', do => 'resume', csrf_token => $token})
    ->status_is(200)
    ->json_is({type => 'success', message => 'All selected schedules resumed.'});
  $t->get_ok('/minion/api/stats')->status_is(200)->json_is('/schedules' => 2);
  $t->patch_ok('/minion/api/schedules' => form => {name => [qw(daily hourly)], do => 'remove', csrf_token => $token})
    ->status_is(200)
    ->json_is({type => 'success', message => 'All selected schedules removed.'});
  $t->get_ok('/minion/api/schedules')->status_is(200)->json_is('/schedules' => []);
  $t->patch_ok('/minion/api/schedules' => form => {name => 'gone', do => 'remove', csrf_token => $token})
    ->status_is(200)
    ->json_is({type => 'danger', message => "Couldn't remove all schedules."});
};

subtest 'Bundled static files' => sub {
  $t->get_ok('/minion/app/minion.js')->status_is(200)->content_type_is('application/javascript');
  $t->get_ok('/minion/app/minion.css')->status_is(200)->content_type_is('text/css');
  my $css = $t->tx->res->body;
  $t->get_ok("/minion/app/$_")->status_is(200) for $css =~ m!url\(\./([^)?#]+)!g;
};

subtest 'Different prefix and return route' => sub {
  plugin 'Minion::Admin' => {route => app->routes->any('/also_minion'), return_to => 'test_home'};
  $t->get_ok('/also_minion')->status_is(200);
  my $config = from_json $t->tx->res->dom->at('#minion')->{'data-config'};
  is $config->{base},     '/also_minion', 'right base';
  is $config->{returnTo}, '/home',        'right return URL';
  $t->get_ok('/also_minion/api/stats')->status_is(200)->json_has('/uptime');
};

# Clean up once we are done
$pg->db->query('DROP SCHEMA minion_admin_test CASCADE');

done_testing();
