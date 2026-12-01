use Mojo::Base -strict, -signatures;
use Test::More;

plan skip_all => 'set TEST_ONLINE to enable this test' unless $ENV{TEST_ONLINE};

use Minion;

our @LOG;
my @GLOBAL;

package MyTest::Task::Hooked {
  use Mojo::Base 'Minion::Job', -signatures;
  sub run ($self, @args)               { push @main::LOG, 'run' }
  sub on_start ($self, $job)           { push @main::LOG, 'start' }
  sub on_finish ($self, $job)          { push @main::LOG, 'finish' }
  sub on_finished ($self, $job, $res)  { push @main::LOG, 'finished' }
  sub on_failed ($self, $job, $err, $retry) { push @main::LOG, "failed:$retry" }
}

package MyTest::Task::HookedFail {
  use Mojo::Base 'Minion::Job', -signatures;
  sub task_options { {attempts => 2} }
  sub run ($self, @args) { die "boom\n" }
  sub on_start ($self, $job) { push @main::LOG, 'start' }
  sub on_failed ($self, $job, $err, $retry) { push @main::LOG, "failed:$retry" }
}

package MyTest::Task::HookedFailFinal {
  use Mojo::Base 'Minion::Job', -signatures;
  sub run ($self, @args) { die "boom\n" }
  sub on_failed ($self, $job, $err, $retry) { push @main::LOG, "failed:$retry" }
}

package MyTest::Task::DyingHook {
  use Mojo::Base 'Minion::Job', -signatures;
  sub run ($self, @args)     { push @main::LOG, 'run' }
  sub on_start ($self, $job) { die "hook exploded\n" }
}

package MyTest::Task::NoHooks {
  use Mojo::Base 'Minion::Job', -signatures;
  sub run ($self, @args) { push @main::LOG, 'run' }
}

package main;

*LOG    = \@main::LOG;
my $minion = Minion->new(Pg => $ENV{TEST_ONLINE});
$minion->reset({all => 1});

$minion->add_task(hooked        => 'MyTest::Task::Hooked');
$minion->add_task(hooked_fail   => 'MyTest::Task::HookedFail');
$minion->add_task(hooked_final  => 'MyTest::Task::HookedFailFinal');
$minion->add_task(dying_hook    => 'MyTest::Task::DyingHook');
$minion->add_task(no_hooks      => 'MyTest::Task::NoHooks');
$minion->add_task(plain_ok      => sub { });
$minion->add_task(plain_fail    => sub { die "plain boom\n" });

$minion->on(job_finished => sub ($m, $job, @rest) { push @GLOBAL, 'finished:' . $job->task });
$minion->on(job_failed   => sub ($m, $job, @rest) { push @GLOBAL, 'failed:' . $job->task });

my @errors;
$minion->app->log->unsubscribe('message')->on(message => sub ($log, $level, @lines) {
  push @errors, @lines if $level eq 'error';
});

sub run_one ($task) {
  $minion->reset({all => 1});
  @LOG = @GLOBAL = @errors = ();
  my $id = $minion->enqueue($task);
  $minion->perform_jobs_in_foreground;
  return $minion->job($id)->info;
}

subtest 'Success hooks run in order' => sub {
  my $info = run_one('hooked');
  is $info->{state}, 'finished', 'job finished';
  is_deeply \@LOG, [qw(start run finish finished)], 'hook order';
};

subtest 'Failure with retry' => sub {
  my $info = run_one('hooked_fail');
  is $info->{state}, 'inactive', 'job scheduled for retry';
  is_deeply \@LOG, [qw(start failed:1)], 'will_retry is true';
};

subtest 'Final failure' => sub {
  my $info = run_one('hooked_final');
  is $info->{state}, 'failed', 'job failed';
  is_deeply \@LOG, ['failed:0'], 'will_retry is false';
};

subtest 'Dying hook does not change job outcome' => sub {
  my $info = run_one('dying_hook');
  is $info->{state}, 'finished', 'job still finished';
  is_deeply \@LOG, ['run'], 'task still ran';
  like "@errors", qr/on_start.*hook exploded/s, 'error logged';
};

subtest 'Global events for class and closure tasks' => sub {
  run_one('hooked');
  is_deeply \@GLOBAL, ['finished:hooked'], 'class task, finished';

  run_one('plain_ok');
  is_deeply \@GLOBAL, ['finished:plain_ok'], 'closure task, finished';

  run_one('plain_fail');
  is_deeply \@GLOBAL, ['failed:plain_fail'], 'closure task, failed';
};

subtest 'Class without hooks' => sub {
  my $info = run_one('no_hooks');
  is $info->{state}, 'finished', 'job finished';
  is_deeply \@LOG, ['run'], 'only the task ran';
};

$minion->reset({all => 1});

done_testing;
