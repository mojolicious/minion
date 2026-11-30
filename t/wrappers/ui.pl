use Mojo::Base -strict;

# Admin UI with fixtures for Playwright tests (t/ui_*.t.js)
use FindBin;
use lib "$FindBin::Bin/../../lib";

use Mojolicious::Lite;
use Mojo::Pg;
use Mojo::Server::Daemon;

# Isolate tests
my $schema = $ENV{MINION_UI_SCHEMA} // 'minion_ui_test';
my $pg     = Mojo::Pg->new($ENV{TEST_ONLINE});
$pg->db->query("DROP SCHEMA IF EXISTS $schema CASCADE");
$pg->db->query("CREATE SCHEMA $schema");
plugin Minion => {Pg => $ENV{TEST_ONLINE}};
my $minion = app->minion;
$minion->backend->pg->search_path([$schema]);

$minion->add_task(test => sub { });
$minion->add_task(fail => sub { die "Something went wrong\n" });

# Finished parent with a finished child (1, 2) and a failed job (3)
my $parent = $minion->enqueue(test => [1] => {notes => {stage => 'ingest'}});
$minion->enqueue(test => [2] => {parents => [$parent]});
$minion->enqueue('fail');
$minion->perform_jobs;

# Active job (4) held by a busy worker (2) with 4 slots and 1 spare, and an idle worker (3) without status
my $busy = $minion->worker->status({jobs => 4, spare => 1})->register;
$minion->enqueue(test => [3] => {queue => 'important'});
$busy->dequeue(0, {queues => ['important']});
$minion->worker->register;

# Delayed job (5) and enough inactive jobs (6-30) for pagination
$minion->enqueue(test => [4] => {delay => 3600});
$minion->enqueue('bulk') for 1 .. 25;

# Named locks
$minion->lock('nightly_import', 3600);
$minion->lock('cache_rebuild',  3600);

# Schedules, one of them paused
$minion->schedule(daily_cleanup => '0 4 * * *'   => 'test');
$minion->schedule(hourly_sync   => '0 * * * *'   => 'test' => [] => {queue => 'important'});
$minion->schedule(weekly_report => '0 9 * * MON' => 'test');
$minion->pause_schedule('weekly_report');

# Last run of a schedule (without dispatching another job)
$minion->backend->pg->db->update(
  'minion_schedules',
  {last_job => $parent, last_run => \"NOW() - INTERVAL '1 day'"},
  {name     => 'daily_cleanup'}
);

get '/home' => {text => 'Home'} => 'home';

plugin 'Minion::Admin' => {return_to => 'home'};

app->log->level('warn');
my $daemon = Mojo::Server::Daemon->new(app => app, listen => ['http://*?fd=3'], silent => 1);
$daemon->run;
