package Mojolicious::Plugin::Minion::Admin;
use Mojo::Base 'Mojolicious::Plugin';

use Mojo::File qw(path);

sub register {
  my ($self, $app, $config) = @_;

  # Config
  my $prefix = $config->{route} // $app->routes->any('/minion');
  $prefix->to(return_to => $config->{return_to} // '/');

  # Static files
  my $resources = path(__FILE__)->sibling('resources');
  push @{$app->static->paths}, $resources->child('public')->to_string;

  # Templates
  push @{$app->renderer->paths}, $resources->child('templates')->to_string;

  # Single page app
  my $dashboard = $prefix->get('/' => \&_app)->name('minion_dashboard');
  $prefix->get('/jobs'      => \&_app)->name('minion_jobs');
  $prefix->get('/locks'     => \&_app)->name('minion_locks');
  $prefix->get('/schedules' => \&_app)->name('minion_schedules');
  $prefix->get('/workers'   => \&_app)->name('minion_workers');

  # Base path for this instance (route names are not unique if the plugin is used more than once)
  $prefix->to(minion_dashboard => $dashboard);

  # API
  my $api = $prefix->any('/api');
  $api->get('/history' => \&_history)->name('minion_history');
  $api->get('/jobs'    => \&_list_jobs)->name('minion_list_jobs');
  $api->patch('/jobs' => \&_manage_jobs)->name('minion_manage_jobs');
  $api->get('/locks' => \&_list_locks)->name('minion_list_locks');
  $api->delete('/locks' => \&_unlock)->name('minion_unlock');
  $api->get('/schedules' => \&_list_schedules)->name('minion_list_schedules');
  $api->patch('/schedules' => \&_manage_schedules)->name('minion_manage_schedules');
  $api->get('/stats'   => \&_stats)->name('minion_stats');
  $api->get('/workers' => \&_list_workers)->name('minion_list_workers');
}

sub _app { shift->render('minion/app') }

sub _history {
  my $c = shift;
  $c->render(json => $c->minion->history);
}

sub _list {
  my ($c, $name, $results, $limit, $offset) = @_;
  Minion::_datetime($_) for @{$results->{$name}};
  $c->render(json => {%$results, limit => 0 + $limit, offset => 0 + $offset});
}

sub _list_jobs {
  my $c = shift;

  my $v = $c->validation;
  $v->optional($_,   'not_empty') for qw(note queue task);
  $v->optional('id', 'not_empty')->num;
  $v->optional('limit')->num(1, undef);
  $v->optional('offset')->num(0, undef);
  $v->optional('state', 'not_empty')->in(qw(active failed finished inactive));
  my $options = {};
  $v->is_valid($_) && ($options->{"${_}s"} = $v->every_param($_)) for qw(id note queue state task);
  my $limit  = $v->param('limit')  || 10;
  my $offset = $v->param('offset') || 0;

  # Invalid ids cannot match any jobs
  return _list($c, jobs => {jobs => [], total => 0}, $limit, $offset) if $v->has_error('id');
  _list($c, jobs => $c->minion->backend->list_jobs($offset, $limit, $options), $limit, $offset);
}

sub _list_locks {
  my $c = shift;

  my $v = $c->validation;
  $v->optional('limit')->num(1, undef);
  $v->optional('offset')->num(0, undef);
  $v->optional('name');
  my $options = {};
  $options->{names} = $v->every_param('name') if $v->is_valid('name');
  my $limit  = $v->param('limit')  || 10;
  my $offset = $v->param('offset') || 0;

  _list($c, locks => $c->minion->backend->list_locks($offset, $limit, $options), $limit, $offset);
}

sub _list_schedules {
  my $c = shift;

  my $v = $c->validation;
  $v->optional('limit')->num(1, undef);
  $v->optional('name', 'not_empty');
  $v->optional('offset')->num(0, undef);
  my $options = {};
  $options->{names} = $v->every_param('name') if $v->is_valid('name');
  my $limit  = $v->param('limit')  || 10;
  my $offset = $v->param('offset') || 0;

  _list($c, schedules => $c->minion->backend->list_schedules($offset, $limit, $options), $limit, $offset);
}

sub _list_workers {
  my $c = shift;

  my $v = $c->validation;
  $v->optional('id')->num;
  $v->optional('limit')->num(1, undef);
  $v->optional('offset')->num(0, undef);
  my $limit   = $v->param('limit')  || 10;
  my $offset  = $v->param('offset') || 0;
  my $options = {};
  $options->{ids} = $v->every_param('id') if $v->is_valid('id');

  # Invalid ids cannot match any workers
  return _list($c, workers => {workers => [], total => 0}, $limit, $offset) if $v->has_error('id');
  _list($c, workers => $c->minion->backend->list_workers($offset, $limit, $options), $limit, $offset);
}

sub _manage_jobs {
  my $c = shift;

  my $v = $c->validation;
  $v->csrf_protect;
  $v->required('id')->num;
  $v->required('do')->in('remove', 'retry', 'sig_int', 'sig_term', 'sig_usr1', 'sig_usr2', 'stop');
  return _notify($c, danger => 'Invalid request.', 400) if $v->has_error;

  my $minion = $c->minion;
  my $ids    = $v->every_param('id');
  my $do     = $v->param('do');
  if ($do eq 'retry') {
    my $fail = grep { my $job = $minion->job($_); $job && $job->retry ? () : 1 } @$ids;
    return $fail
      ? _notify($c, danger  => "Couldn't retry all jobs.")
      : _notify($c, success => 'All selected jobs retried.');
  }
  elsif ($do eq 'remove') {
    my $fail = grep { my $job = $minion->job($_); $job && $job->remove ? () : 1 } @$ids;
    return _notify($c, danger => "Couldn't remove all jobs.") if $fail;
    my $id_list        = join ', ', @$ids;
    my $remote_address = $c->tx->remote_address;
    $c->log->debug(qq{Jobs removed by user "$remote_address": $id_list});
    return _notify($c, success => 'All selected jobs removed.');
  }
  elsif ($do eq 'stop') {
    $minion->broadcast(stop => [$_]) for @$ids;
    return _notify($c, info => 'Trying to stop all selected jobs.');
  }

  my $signal = uc($do =~ s/^sig_//r);
  $minion->broadcast(kill => [$signal, $_]) for @$ids;
  _notify($c, info => "Trying to send $signal signal to all selected jobs.");
}

sub _manage_schedules {
  my $c = shift;

  my $v = $c->validation;
  $v->csrf_protect;
  $v->required('name');
  $v->required('do')->in('pause', 'resume', 'remove');
  return _notify($c, danger => 'Invalid request.', 400) if $v->has_error;

  my $minion = $c->minion;
  my $names  = $v->every_param('name');
  my $do     = $v->param('do');
  if ($do eq 'pause') {
    my $fail = grep { $minion->pause_schedule($_) ? () : 1 } @$names;
    return $fail
      ? _notify($c, danger  => "Couldn't pause all schedules.")
      : _notify($c, success => 'All selected schedules paused.');
  }
  elsif ($do eq 'resume') {
    my $fail = grep { $minion->resume_schedule($_) ? () : 1 } @$names;
    return $fail
      ? _notify($c, danger  => "Couldn't resume all schedules.")
      : _notify($c, success => 'All selected schedules resumed.');
  }

  my $fail = grep { $minion->unschedule($_) ? () : 1 } @$names;
  $fail
    ? _notify($c, danger  => "Couldn't remove all schedules.")
    : _notify($c, success => 'All selected schedules removed.');
}

sub _notify {
  my ($c, $type, $message, $status) = @_;
  $c->render(json => {type => $type, message => $message}, status => $status // 200);
}

sub _stats {
  my $c = shift;
  $c->render(json => $c->minion->stats);
}

sub _unlock {
  my $c = shift;

  my $v = $c->validation;
  $v->csrf_protect;
  $v->required('name');
  return _notify($c, danger => 'Invalid request.', 400) if $v->has_error;

  my $minion = $c->minion;
  $minion->unlock($_) for @{$v->every_param('name')};
  _notify($c, success => 'All selected named locks released.');
}

1;

=encoding utf8

=head1 NAME

Mojolicious::Plugin::Minion::Admin - Admin UI

=head1 SYNOPSIS

  # Mojolicious
  $self->plugin('Minion::Admin');

  # Mojolicious::Lite
  plugin 'Minion::Admin';

  # Secure access to the admin ui with Basic authentication
  my $under = $self->routes->under('/minion' =>sub ($c) {
    return 1 if $c->req->url->to_abs->userinfo eq 'Bender:rocks';
    $c->res->headers->www_authenticate('Basic');
    $c->render(text => 'Authentication required!', status => 401);
    return undef;
  });
  $self->plugin('Minion::Admin' => {route => $under});

=head1 DESCRIPTION

L<Mojolicious::Plugin::Minion::Admin> is a L<Mojolicious> plugin providing an admin ui for the L<Minion> job queue.

=head1 OPTIONS

L<Mojolicious::Plugin::Minion::Admin> supports the following options.

=head2 return_to

  # Mojolicious::Lite
  plugin 'Minion::Admin' => {return_to => 'some_route'};

Name of route or path to return to when leaving the admin ui, defaults to C</>.

=head2 route

  # Mojolicious::Lite
  plugin 'Minion::Admin' => {route => app->routes->any('/admin')};

L<Mojolicious::Routes::Route> object to attach the admin ui to, defaults to generating a new one with the prefix
C</minion>.

=head1 METHODS

L<Mojolicious::Plugin::Minion::Admin> inherits all methods from L<Mojolicious::Plugin> and implements the following new
ones.

=head2 register

  $plugin->register(Mojolicious->new);

Register plugin in L<Mojolicious> application.

=head1 SEE ALSO

L<Minion>, L<Minion::Guide>, L<https://minion.pm>, L<Mojolicious::Guides>, L<https://mojolicious.org>.

=cut
