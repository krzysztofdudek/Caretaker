# Which containers are whose: `docker run` and `create` get a label, and what Compose makes new is written down. Read by pass.sh.
[ -n "${LC_CARETAKER:-}" ] || return 0
[ -r "$_caretaker_data/rules" ] && grep -qx programs "$_caretaker_data/rules" || return 0

_caretaker_label=$(sed -n 's/.*"container_label"[[:space:]]*:[[:space:]]*"\([A-Za-z0-9._-]*\)".*/\1/p' "${_caretaker_guard%/*}/config/settings.json" 2>/dev/null)
_caretaker_label=${_caretaker_label:-caretaker.conversation}
_caretaker_nl='
'

# The words before the verb, counted so that the label can be put in behind it. Those that say which docker is meant
# and which Compose project are kept one a line, so that a space stays where it was.
_caretaker_words=0 _caretaker_docker= _caretaker_which= _caretaker_verb= _caretaker_compose=0 _caretaker_value= _caretaker_piped=0
_caretaker_project=${COMPOSE_PROJECT_NAME:-} _caretaker_project_folder=.
[ "$_caretaker_name" = docker ] || _caretaker_compose=1
for _caretaker_word in "$@"; do
  _caretaker_words=$((_caretaker_words + 1))
  if [ -n "$_caretaker_value" ]; then
    case $_caretaker_value in
      docker) _caretaker_docker=$_caretaker_docker$_caretaker_word$_caretaker_nl ;;
      -f | --file) case $_caretaker_word in - | /dev/stdin) _caretaker_piped=1 ;; esac ;;
      -p | --project-name) _caretaker_project=$_caretaker_word ;;
      --project-directory) _caretaker_project_folder=$_caretaker_word ;;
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
        -f- | --file=- | --file=/dev/stdin) _caretaker_piped=1 ;;
        --project-name=*) _caretaker_project=${_caretaker_word#*=} ;;
        --project-directory=*) _caretaker_project_folder=${_caretaker_word#*=} ;;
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

# The containers of this project. The input is the real command's: from a file on it only the project is known.
_caretaker_listed() {
  set -f
  IFS=$_caretaker_nl
  if [ $_caretaker_piped = 1 ]; then
    if [ -n "$_caretaker_project" ]; then _caretaker_by=project=$_caretaker_project
    else _caretaker_by=project.working_dir=$(CDPATH= cd -- "$_caretaker_project_folder" 2>/dev/null && pwd -P); fi
    set -- "$_caretaker_cli" $_caretaker_docker ps -aq --no-trunc --filter "label=com.docker.compose.$_caretaker_by"
  elif [ $_caretaker_name = docker ]; then
    set -- "$_caretaker_cli" $_caretaker_docker compose $_caretaker_which ps -aq --no-trunc
  else
    set -- "$_caretaker_program" $_caretaker_which ps -aq --no-trunc
  fi
  unset IFS
  set +f
  ( _caretaker_mark "${1##*/}" "$1"; _caretaker_within "$@" ) 2>/dev/null </dev/null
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
  1:up | 1:run | 1:create)
    _caretaker_found=
    _caretaker_next ''
    [ -n "$_caretaker_found" ] || return 0
    _caretaker_program=$_caretaker_found _caretaker_cli=$_caretaker_found
    if [ $_caretaker_name != docker ]; then
      _caretaker_name=docker _caretaker_found=
      _caretaker_next ''
      _caretaker_cli=$_caretaker_found _caretaker_name=docker-compose
    fi
    _caretaker_known=1
    _caretaker_before=$(_caretaker_listed)
    # without this list nobody can tell what is new
    [ $? != 124 ] || _caretaker_known=0
    # Behind this shell, so that a signal to it reaches Compose and what is new is written down after. A shell
    # without job control has such a program ignore INT and QUIT, and reads /dev/null for it: both are undone.
    _caretaker_mark "$_caretaker_name" "$_caretaker_program"
    exec 3<&0
    perl -e '$SIG{INT} = $SIG{QUIT} = "DEFAULT"; exec @ARGV or exit 127' "$_caretaker_program" "$@" <&3 3<&- &
    _caretaker_child=$!
    exec 3<&-
    unset CARETAKER_GUARD_PASSED
    trap 'kill -TERM $_caretaker_child 2>/dev/null' TERM
    trap 'kill -HUP $_caretaker_child 2>/dev/null' HUP
    # the terminal sends it to Compose too
    trap : INT QUIT
    while :; do
      wait $_caretaker_child
      _caretaker_code=$?
      kill -0 $_caretaker_child 2>/dev/null || break
    done
    wait $_caretaker_child 2>/dev/null
    _caretaker_last=$?
    [ $_caretaker_last = 127 ] || _caretaker_code=$_caretaker_last
    [ $_caretaker_known = 1 ] || exit $_caretaker_code
    _caretaker_context=${DOCKER_HOST:-${DOCKER_CONTEXT:-}}
    [ -n "$_caretaker_context" ] || [ -z "$_caretaker_cli" ] || _caretaker_context=$(_caretaker_mark docker "$_caretaker_cli"; exec "$_caretaker_cli" context show 2>/dev/null </dev/null)
    _caretaker_listed | while IFS= read -r _caretaker_id; do
      case "
$_caretaker_before
" in *"
$_caretaker_id
"*) ;; *) printf '%s\t%s\t%s\n' "$_caretaker_id" "$LC_CARETAKER" "${_caretaker_context:-default}" 2>/dev/null >>"$_caretaker_data/containers" ;; esac
    done
    exit $_caretaker_code ;;
esac
