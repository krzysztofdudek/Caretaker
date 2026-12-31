# Which containers are whose: `docker run` and `create` get a label, what Compose makes new is written down, and so is
# what a `start`, `restart` or `up` did start of what was there. Read by pass.sh.
[ -n "${LC_CARETAKER:-}" ] || return 0
[ -r "$_caretaker_data/rules" ] && grep -qx programs "$_caretaker_data/rules" || return 0

_caretaker_label=$(sed -n 's/.*"container_label"[[:space:]]*:[[:space:]]*"\([A-Za-z0-9._-]*\)".*/\1/p' "${_caretaker_guard%/*}/config/settings.json" 2>/dev/null)
_caretaker_label=${_caretaker_label:-caretaker.conversation}
_caretaker_nl='
'

# The words before the verb, counted so that the label can be put in behind it. Those that say which docker is meant
# and which Compose project are kept one a line, so that a space stays where it was.
_caretaker_words=0 _caretaker_docker= _caretaker_which= _caretaker_verb= _caretaker_compose=0 _caretaker_value= _caretaker_piped=0
_caretaker_project=${COMPOSE_PROJECT_NAME:-} _caretaker_project_folder=. _caretaker_first_file=
# Compose takes the folder of its first file for the project's, also for /dev/fd
_caretaker_from() {
  ! _caretaker_pipe "$1" || _caretaker_piped=1
  case $_caretaker_first_file:$1 in
    :- | :/dev/stdin) ;;
    :/*) _caretaker_project_folder=${1%/*}/ ;;
    :*/*) _caretaker_project_folder=./${1%/*} ;;
  esac
  _caretaker_first_file=${_caretaker_first_file:-$1}
}
for _caretaker_word in "$@"; do
  _caretaker_words=$((_caretaker_words + 1))
  if [ -n "$_caretaker_value" ]; then
    case $_caretaker_value in
      docker) _caretaker_docker=$_caretaker_docker$_caretaker_word$_caretaker_nl ;;
      -f | --file) _caretaker_from "$_caretaker_word" ;;
      --env-file) ! _caretaker_pipe "$_caretaker_word" || _caretaker_piped=1 ;;
      -p | --project-name) _caretaker_project=$_caretaker_word ;;
      --project-directory) _caretaker_project_folder=$_caretaker_word _caretaker_first_file=- ;;
    esac
    case $_caretaker_value in docker | skip) ;; *) _caretaker_which=$_caretaker_which$_caretaker_word$_caretaker_nl ;; esac
    _caretaker_value=
    continue
  fi
  case $_caretaker_compose:$_caretaker_word in
    0:-H | 0:--host | 0:-c | 0:--context | 0:--config | 0:-l | 0:--log-level | 0:--tlscacert | 0:--tlscert | 0:--tlskey)
      _caretaker_docker=$_caretaker_docker$_caretaker_word$_caretaker_nl _caretaker_value=docker ;;
    1:-f | 1:--file | 1:-p | 1:--project-name | 1:--project-directory | 1:--env-file | 1:--profile)
      _caretaker_which=$_caretaker_which$_caretaker_word$_caretaker_nl _caretaker_value=$_caretaker_word ;;
    0:compose) _caretaker_compose=1 ;;
    0:container) ;;
    *:--ansi | *:--progress | *:--parallel) _caretaker_value=skip ;;
    0:-*) _caretaker_docker=$_caretaker_docker$_caretaker_word$_caretaker_nl ;;
    1:-*)
      case $_caretaker_word in
        --file=*) _caretaker_from "${_caretaker_word#*=}" ;;
        --env-file=*) ! _caretaker_pipe "${_caretaker_word#*=}" || _caretaker_piped=1 ;;
        -f?*) _caretaker_from "${_caretaker_word#-f}" ;;
        --project-name=*) _caretaker_project=${_caretaker_word#*=} ;;
        --project-directory=*) _caretaker_project_folder=${_caretaker_word#*=} _caretaker_first_file=- ;;
        -p?*) _caretaker_project=${_caretaker_word#-p} ;;
      esac
      _caretaker_which=$_caretaker_which$_caretaker_word$_caretaker_nl ;;
    *) _caretaker_verb=$_caretaker_word; break ;;
  esac
done

# <program> <arguments>: ended by force after so many seconds, with 124, and all it started with it: what is left of it would hold
# the output, and whoever reads that waits. Docker's programs do not end at an ALRM of their own.
_caretaker_limit=5
_caretaker_within() {
  exec perl -e 'my $limit = shift; my $child = fork; exit 125 unless defined $child;
    if (!$child) { setpgrp(0, 0); exec @ARGV or exit 127 }
    setpgrp($child, $child);
    my $over = sub { my $code = shift; kill "KILL", -$child; exit $code };
    $SIG{ALRM} = sub { $over->(124) }; $SIG{INT} = $SIG{TERM} = $SIG{HUP} = sub { $over->(130) };
    alarm $limit; waitpid $child, 0; exit($? & 127 ? 125 : $? >> 8)' $_caretaker_limit "$@"
}

# The containers of this project, or of its services that are given one a line. The input is the real command's: from a
# file on it only the project is known.
_caretaker_listed() {
  _caretaker_only=${1:-}
  set -f
  IFS=$_caretaker_nl
  if [ $_caretaker_piped = 1 ]; then
    if [ -n "$_caretaker_project" ]; then _caretaker_by=project=$_caretaker_project
    elif case $_caretaker_project_folder in /dev/fd/ | /proc/*/fd/) ;; *) false ;; esac; then _caretaker_by=project.working_dir=${_caretaker_project_folder%/}
    else _caretaker_by=project.working_dir=$(CDPATH= cd -- "$_caretaker_project_folder" 2>/dev/null && pwd -P); fi
    set -- "$_caretaker_cli" $_caretaker_docker ps -aq --no-trunc --filter "label=com.docker.compose.$_caretaker_by"
  elif [ $_caretaker_name = docker ]; then
    set -- "$_caretaker_cli" $_caretaker_docker compose $_caretaker_which ps -aq --no-trunc $_caretaker_only
  else
    set -- "$_caretaker_program" $_caretaker_which ps -aq --no-trunc $_caretaker_only
  fi
  unset IFS
  set +f
  ( _caretaker_mark "${1##*/}" "$1"; _caretaker_within "$@" ) 2>/dev/null </dev/null
}

# <id or name>...: the full number of each and when it was last started, as Docker says it
_caretaker_starts() {
  ( _caretaker_mark docker "$_caretaker_cli"
    set -f
    IFS=$_caretaker_nl
    _caretaker_within "$_caretaker_cli" $_caretaker_docker inspect --type container --format '{{.Id}} {{.State.StartedAt}}' "$@" ) 2>/dev/null </dev/null
}

_caretaker_context_name() {
  _caretaker_context=${DOCKER_HOST:-${DOCKER_CONTEXT:-}}
  [ -n "$_caretaker_context" ] || [ -z "$_caretaker_cli" ] || _caretaker_context=$(_caretaker_mark docker "$_caretaker_cli"; exec "$_caretaker_cli" context show 2>/dev/null </dev/null)
  _caretaker_context=${_caretaker_context:-default}
}

# The command, behind this shell, so that a signal to it reaches the program and what it did is written down after. A
# shell without job control has such a program ignore INT and QUIT, and reads /dev/null for it: both are undone.
_caretaker_run() {
  _caretaker_mark "$_caretaker_name" "$_caretaker_program"
  _caretaker_free
  eval "exec $_caretaker_input<&0"
  eval "perl -e '\$SIG{INT} = \$SIG{QUIT} = \"DEFAULT\"; exec @ARGV or exit 127' \"\$_caretaker_program\" \"\$@\" <&$_caretaker_input $_caretaker_input<&- &"
  _caretaker_child=$!
  eval "exec $_caretaker_input<&-"
  unset CARETAKER_GUARD_PASSED
  trap 'kill -TERM $_caretaker_child 2>/dev/null' TERM
  trap 'kill -HUP $_caretaker_child 2>/dev/null' HUP
  # the terminal sends it to the program too
  trap : INT QUIT
  while :; do
    wait $_caretaker_child
    _caretaker_code=$?
    kill -0 $_caretaker_child 2>/dev/null || break
  done
  wait $_caretaker_child 2>/dev/null
  _caretaker_last=$?
  [ $_caretaker_last = 127 ] || _caretaker_code=$_caretaker_last
}

# A line for each container of $1 (what was there before) that the command did start: its StartedAt is a new one.
_caretaker_note_starts() {
  [ $_caretaker_code = 0 ] && [ -n "$1" ] || return 0
  _caretaker_before_starts=$1
  set -f
  IFS=$_caretaker_nl
  set --
  for _caretaker_id in $_caretaker_before_starts; do set -- "$@" "${_caretaker_id%% *}"; done
  unset IFS
  set +f
  _caretaker_after=$(_caretaker_starts "$@")
  # bash 3.2 of a Mac takes a lone `)` for the end of `$(`
  _caretaker_new=$(printf '%s\n' "$_caretaker_after" | while IFS= read -r _caretaker_id; do
    case "$_caretaker_nl$_caretaker_before_starts$_caretaker_nl" in (*"$_caretaker_nl$_caretaker_id$_caretaker_nl"*) ;; (*) printf '%s\n' "$_caretaker_id" ;; esac
  done)
  [ -n "$_caretaker_new" ] || return 0
  _caretaker_context_name
  _caretaker_now=$(date +%s)
  printf '%s\n' "$_caretaker_new" | while IFS=' ' read -r _caretaker_id _caretaker_at; do
    printf '%s\t%s\t%s\t%s\t%s\n' "$_caretaker_id" "$LC_CARETAKER" "$_caretaker_context" "$_caretaker_now" "$_caretaker_at" 2>/dev/null >>"$_caretaker_data/started"
  done
}

case $_caretaker_compose:$_caretaker_verb in
  0:run | 0:create)
    # the label goes right behind the verb
    _caretaker_n=$#
    _caretaker_at=0
    for _caretaker_word in "$@"; do
      _caretaker_at=$((_caretaker_at + 1))
      set -- "$@" "$_caretaker_word"
      [ $_caretaker_at != $_caretaker_words ] || set -- "$@" --label "$_caretaker_label=$LC_CARETAKER"
    done
    shift $_caretaker_n ;;
  0:start | 0:restart)
    # attached, it ends long after it started, and the StartedAt read then may be of another's start
    _caretaker_names= _caretaker_skip=0 _caretaker_at=0
    for _caretaker_word in "$@"; do
      _caretaker_at=$((_caretaker_at + 1))
      [ $_caretaker_at -gt $_caretaker_words ] || continue
      if [ $_caretaker_skip = 1 ]; then _caretaker_skip=0; continue; fi
      case $_caretaker_word in
        --attach | --interactive | --help) return 0 ;;
        -t | --time | --timeout | -s | --signal | --detach-keys | --checkpoint | --checkpoint-dir) _caretaker_skip=1 ;;
        --*) ;;
        -*[ai]*) [ $_caretaker_verb != start ] || return 0 ;;
        -*) ;;
        *) _caretaker_names=$_caretaker_names$_caretaker_word$_caretaker_nl ;;
      esac
    done
    [ -n "$_caretaker_names" ] || return 0
    _caretaker_found=
    _caretaker_next ''
    [ -n "$_caretaker_found" ] || return 0
    _caretaker_program=$_caretaker_found _caretaker_cli=$_caretaker_found
    _caretaker_stood=$(
      set -f
      IFS=$_caretaker_nl
      _caretaker_starts $_caretaker_names)
    # without an answer nobody can tell what gets started
    [ $? != 124 ] || return 0
    _caretaker_run "$@"
    _caretaker_note_starts "$_caretaker_stood"
    exit $_caretaker_code ;;
  1:up | 1:run | 1:create | 1:start | 1:restart)
    # A start is noted for the services that are named, or for all when none is, and only when the command ends right
    # after it: one that stays attached or waits leaves time for a start by somebody else, which would count as its own.
    _caretaker_noting=1 _caretaker_at=0 _caretaker_skip=0 _caretaker_services=
    [ $_caretaker_verb != run ] && [ $_caretaker_verb != create ] && [ $_caretaker_verb != up ] || _caretaker_noting=0
    if [ $_caretaker_verb != run ] && [ $_caretaker_verb != create ]; then
      _caretaker_waits=0
      for _caretaker_word in "$@"; do
        _caretaker_at=$((_caretaker_at + 1))
        [ $_caretaker_at -gt $_caretaker_words ] || continue
        if [ $_caretaker_skip = 1 ]; then _caretaker_skip=0; continue; fi
        case $_caretaker_word in
          --scale | --timeout | --exit-code-from | --pull | --attach | --no-attach | --wait-timeout) _caretaker_skip=1 ;;
          --wait | --wait=* | --detach=[!t1T]*) _caretaker_waits=1 ;;
          --detach | --detach=*) _caretaker_noting=1 ;;
          --*) ;;
          -*)
            case ${_caretaker_word%%[t=]*} in *d*) _caretaker_noting=1 ;; esac
            case $_caretaker_word in *t) _caretaker_skip=1 ;; esac ;;
          *) _caretaker_services=$_caretaker_services$_caretaker_word$_caretaker_nl ;;
        esac
      done
      [ $_caretaker_waits = 0 ] || _caretaker_noting=0
      # which containers a service of a piped file has cannot be asked
      [ $_caretaker_piped = 0 ] || [ -z "$_caretaker_services" ] || _caretaker_noting=0
    fi
    _caretaker_making=1
    case $_caretaker_verb in start | restart) _caretaker_making=0 ;; esac
    _caretaker_found=
    _caretaker_next ''
    [ -n "$_caretaker_found" ] || return 0
    _caretaker_program=$_caretaker_found _caretaker_cli=$_caretaker_found
    if [ $_caretaker_name != docker ]; then
      _caretaker_name=docker _caretaker_found=
      _caretaker_next ''
      _caretaker_cli=$_caretaker_found _caretaker_name=docker-compose
    fi
    _caretaker_known=1 _caretaker_before=
    if [ $_caretaker_making = 1 ] || { [ $_caretaker_noting = 1 ] && [ -z "$_caretaker_services" ]; }; then
      _caretaker_before=$(_caretaker_listed)
      # without this list nobody can tell what is new
      [ $? != 124 ] || _caretaker_known=0
    fi
    _caretaker_stood=
    if [ $_caretaker_noting = 1 ] && [ $_caretaker_known = 1 ] && [ -n "$_caretaker_cli" ]; then
      _caretaker_told=$_caretaker_before
      [ -z "$_caretaker_services" ] || _caretaker_told=$(_caretaker_listed "$_caretaker_services") || _caretaker_told=
      if [ -n "$_caretaker_told" ]; then
        _caretaker_stood=$(
          set -f
          IFS=$_caretaker_nl
          _caretaker_starts $_caretaker_told)
        [ $? != 124 ] || _caretaker_stood=
      fi
    fi
    _caretaker_run "$@"
    [ $_caretaker_known = 1 ] || exit $_caretaker_code
    _caretaker_note_starts "$_caretaker_stood"
    [ $_caretaker_making = 1 ] || exit $_caretaker_code
    _caretaker_context_name
    _caretaker_listed | while IFS= read -r _caretaker_id; do
      case "
$_caretaker_before
" in *"
$_caretaker_id
"*) ;; *) printf '%s\t%s\t%s\n' "$_caretaker_id" "$LC_CARETAKER" "$_caretaker_context" 2>/dev/null >>"$_caretaker_data/containers" ;; esac
    done
    exit $_caretaker_code ;;
esac
