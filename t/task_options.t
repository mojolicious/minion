use Mojo::Base -strict;

use Test::More;

plan skip_all => 'set TEST_ONLINE to enable this test' unless $ENV{TEST_ONLINE};

use Minion;

package MyTest::Task::Mail {
  use Mojo::Base 'Minion::Job', -signatures;
  sub task_options { {attempts => 5, queue => 'mail', priority => 5} }
  sub run ($self, @args) { }
}

package MyTest::Task::Flaky {
  use Mojo::Base 'Minion::Job', -signatures;
  sub task_options { {attempts => 2, backoff => sub { 100 }} }
  sub run ($self, @args) { die "boom\n" }
}

package MyTest::Task::FlakyDefault {
  use Mojo::Base 'Minion::Job', -signatures;
  sub task_options { {attempts => 2} }
  sub run ($self, @args) { die "boom\n" }
}

package MyTest::Task::Slow {
  use Mojo::Base 'Minion::Job', -signatures;
  sub task_options { {timeout => 1} }
  sub run ($self, @args) { sleep 5 }
}

package main;

my $minion = Minion->new(Pg => $ENV{TEST_ONLINE});
$minion->reset({all => 1});

$minion->add_task(mail => 'MyTest::Task::Mail');
$minion->add_task(flaky => 'MyTest::Task::Flaky');
$minion->add_task(flaky_default => 'MyTest::Task::FlakyDefault');
$minion->add_task(slow => 'MyTest::Task::Slow');
$minion->add_task(plain => sub { });

subtest 'Class defaults are applied' => sub {
  my $info = $minion->job($minion->enqueue('mail'))->info;
  is $info->{queue},    'mail', 'class queue';
  is $info->{priority}, 5,      'class priority';
  is $info->{attempts}, 5,      'class attempts';
};

subtest 'Explicit options win' => sub {
  my $id   = $minion->enqueue(mail => [] => {priority => 1, queue => 'other'});
  my $info = $minion->job($id)->info;
  is $info->{queue},    'other', 'explicit queue';
  is $info->{priority}, 1,       'explicit priority';
  is $info->{attempts}, 5,       'class attempts still applied';
};

subtest 'Closure tasks are unchanged' => sub {
  my $info = $minion->job($minion->enqueue('plain'))->info;
  is $info->{queue},    'default', 'default queue';
  is $info->{priority}, 0,         'default priority';
  is $info->{attempts}, 1,         'default attempts';
};

subtest 'Schedules get class defaults' => sub {
  $minion->schedule(daily => '0 4 * * *' => 'mail');
  my $s = $minion->list_schedules(0, 1, {names => ['daily']})->{schedules}[0];
  is $s->{queue},    'mail', 'schedule queue';
  is $s->{priority}, 5,      'schedule priority';
};

subtest 'Per-task backoff' => sub {
  $minion->reset({all => 1});
  my $id = $minion->enqueue('flaky');
  $minion->perform_jobs_in_foreground;
  my $info = $minion->job($id)->info;
  is $info->{state}, 'inactive', 'retry scheduled';
  my $delay = $info->{delayed} - $info->{time};
  ok $delay > 90 && $delay <= 100, "task backoff used ($delay)";
};

subtest 'Global backoff as fallback' => sub {
  $minion->reset({all => 1});
  my $id = $minion->enqueue('flaky_default');
  $minion->perform_jobs_in_foreground;
  my $info  = $minion->job($id)->info;
  my $delay = $info->{delayed} - $info->{time};
  ok $delay > 10 && $delay <= 15, "global backoff used ($delay)";
};

subtest 'Timeout' => sub {
  $minion->reset({all => 1});
  my $id = $minion->enqueue('slow');
  my $start = time;
  $minion->perform_jobs_in_foreground;
  my $info = $minion->job($id)->info;
  is $info->{state}, 'failed', 'job failed';
  like $info->{result}, qr/timed out/, 'timeout message';
  ok time - $start < 4, 'stopped early';
};

$minion->reset({all => 1});

done_testing;
