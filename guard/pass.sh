# What every command in bin/ and only/ does: ask judge.sh, then start the next program of this name. docs/guards.md, part 2.
# Read by the small files there, so $0 is the command. Its variables have a prefix: the caller's go on as they were.
_caretaker_name=${0##*/}
_caretaker_bin=$(CDPATH= cd -- "${0%/*}" && pwd -P)
case $_caretaker_bin in */only/*) _caretaker_guard=${_caretaker_bin%/only/*} ;; *) _caretaker_guard=${_caretaker_bin%/bin} ;; esac
_caretaker_data=${_caretaker_guard%/*}/data/guard

# The last stop for two wrappers that call each other in a way the mark below does not see. Every program started from
# here, from record.sh or from judge.sh inherits the count. A real chain passes a few times: make, a script, sudo, docker.
case ${CARETAKER_GUARD_DEPTH:-0} in *[!0-9]*) CARETAKER_GUARD_DEPTH=0 ;; esac
if [ "${CARETAKER_GUARD_DEPTH:-0}" -ge 10 ]; then
  printf 'Caretaker: %s was not started: it came back to the guard 10 times in one chain, so two wrappers of that name call each other.\n' "$_caretaker_name" >&2
  exit 126
fi
CARETAKER_GUARD_DEPTH=$((${CARETAKER_GUARD_DEPTH:-0} + 1))
export CARETAKER_GUARD_DEPTH

# The next program of this name in PATH, past our folders and the one that already had its turn.
_caretaker_next() {
  _caretaker_old=$IFS
  IFS=:
  set -f
  for _caretaker_folder in $PATH; do
    case $_caretaker_folder in '' | "$_caretaker_guard"/* | "$1") continue ;; esac
    [ -x "$_caretaker_folder/$_caretaker_name" ] && ! [ "$_caretaker_folder" -ef "$_caretaker_bin" ] && { _caretaker_found=$_caretaker_folder/$_caretaker_name; break; }
  done
  set +f
  IFS=$_caretaker_old
}

# A script that comes next may call back here, so it is told who has asked already; a compiled program passes nothing on.
# Whoever starts what comes next goes through this, or two scripts of one name may call each other without end.
_caretaker_mark() { # <name> <program>
  IFS= read -r -n 2 _caretaker_head 2>/dev/null <"$2" || _caretaker_head=$(head -c 2 "$2" 2>/dev/null)
  [ "$_caretaker_head" != '#!' ] || { CARETAKER_GUARD_PASSED="$1:${2%/*}"; export CARETAKER_GUARD_PASSED; }
}

_caretaker_start() {
  _caretaker_found=
  _caretaker_next "${_caretaker_passed:-}"
  [ -n "$_caretaker_found" ] || { printf '%s: command not found\n' "$_caretaker_name" >&2; exit 127; }
  _caretaker_mark "$_caretaker_name" "$_caretaker_found"
  exec "$_caretaker_found" "$@"
}

case ${CARETAKER_GUARD_PASSED:-} in
  "$_caretaker_name":*)
    _caretaker_passed=${CARETAKER_GUARD_PASSED#*:}
    unset CARETAKER_GUARD_PASSED
    _caretaker_start "$@" ;;
esac
unset CARETAKER_GUARD_PASSED
[ "${CARETAKER_GUARD:-}" != off ] && [ ! -e "$_caretaker_guard/off" ] || _caretaker_start "$@"
_caretaker_shell=

# Only 3 stops a command. Any other fault of ours lets it go on, and says so.
_caretaker_ask() { # <what judge.sh is given>
  if [ -r "$_caretaker_guard/judge.sh" ]; then
    /bin/sh "$_caretaker_guard/judge.sh" "$@"
    _caretaker_code=$?
  else
    _caretaker_code=127
  fi
  case $_caretaker_code in
    0) ;;
    3) exit 1 ;;
    4) exit 126 ;;
    *)
      echo "Caretaker's guard did not work, so this command ran without it." >&2
      printf '%s\t%s\t%s\tjudge.sh ended with %s\n' "$(date +%s)" "${LC_CARETAKER:-}" "$_caretaker_name" "$_caretaker_code" 2>/dev/null >>"$_caretaker_data/faults" ;;
  esac
}

# A virtual machine that is off stays off, whoever calls. While its program runs this starts none.
case $_caretaker_name in
  orb | orbctl | open | ssh | scp | sftp | docker | docker-compose)
    _caretaker_system=${CARETAKER_GUARD_SYSTEM:-}
    [ -n "$_caretaker_system" ] || [ ! -d /System/Library ] || _caretaker_system=Darwin
    if [ "$_caretaker_system" = Darwin ] && [ -r "$_caretaker_guard/machines.sh" ]; then
      . "$_caretaker_guard/machines.sh"
      ! _caretaker_host_watched "$_caretaker_data" || ! _caretaker_host_off || _caretaker_ask machines "$_caretaker_name" "$@"
    fi
    # an application hands on what it was started with, and the shells in it are the person's
    [ $_caretaker_name != open ] || unset LC_CARETAKER CLAUDE_CODE_SESSION_ID CODEX_THREAD_ID COPILOT_AGENT_SESSION_ID LEASE_RUN CARETAKER_GUARD_DEPTH CARETAKER_GUARD_SHELL
    case $_caretaker_name in docker | docker-compose) ;; *) _caretaker_start "$@" ;; esac ;;
esac

# `rm` without -r or -d removes no folder, and nobody is asked.
if [ $_caretaker_name = rm ]; then
  _caretaker_deep=0
  for _caretaker_word in "$@"; do
    case $_caretaker_word in
      --) break ;;
      --recursive | --dir) _caretaker_deep=1 ;;
      --*) ;;
      -*[rRd]*) _caretaker_deep=1 ;;
    esac
  done
  [ $_caretaker_deep = 1 ] || _caretaker_start "$@"
fi

# The commands of a Mac. An agent's own program, such as for its sign-in, is not asked like a command of a shell.
_caretaker_mac=0
case $_caretaker_name in
  security | sudo | lldb | xcrun | xctrace | swift | osascript)
    case ${CARETAKER_GUARD_SYSTEM:-} in Darwin) ;; '') [ -d /System/Library ] || _caretaker_start "$@" ;; *) _caretaker_start "$@" ;; esac
    grep -qx windows "$_caretaker_data/rules" 2>/dev/null || _caretaker_start "$@"
    _caretaker_mac=1 ;;
esac

# as in judge.sh
_caretaker_computer() {
  _caretaker_computer_=
  [ ! -r "$_caretaker_data/name" ] || IFS= read -r _caretaker_computer_ <"$_caretaker_data/name"
  [ -n "$_caretaker_computer_" ] || { _caretaker_computer_=$(uname -n); _caretaker_computer_=${_caretaker_computer_%%.*}; }
  printf '%s' "$_caretaker_computer_"
}

# `sudo` fails instead of asking. `-S` reads the password from the command, so it stays as typed, joined with others too.
if [ $_caretaker_name = sudo ]; then
  _caretaker_value=0
  for _caretaker_word in "$@"; do
    if [ $_caretaker_value = 1 ]; then _caretaker_value=0; continue; fi
    case $_caretaker_word in
      --askpass) _caretaker_word=-A ;;
      --stdin) _caretaker_word=-S ;;
      --) break ;;
      --user | --group | --host | --prompt | --close-from | --chdir | --role | --type | --command-timeout | --other-user | --chroot) _caretaker_value=1; continue ;;
      --*) continue ;;
      -?*) ;;
      *=*) continue ;;
      *) break ;;
    esac
    _caretaker_rest=${_caretaker_word#-}
    while [ -n "$_caretaker_rest" ]; do
      _caretaker_letter=${_caretaker_rest%"${_caretaker_rest#?}"}
      _caretaker_rest=${_caretaker_rest#?}
      case $_caretaker_letter in
        A) echo "Caretaker: nothing was run. sudo -A would open a password window. Give your person the command, for a terminal on $(_caretaker_computer)." >&2; exit 1 ;;
        S) _caretaker_start "$@" ;;
        [ughpCTrtRDU]) [ -n "$_caretaker_rest" ] || _caretaker_value=1; break ;;
      esac
    done
  done
  _caretaker_found=
  _caretaker_next ''
  [ -n "$_caretaker_found" ] || _caretaker_start "$@"
  _caretaker_mark sudo "$_caretaker_found"
  "$_caretaker_found" -n "$@"
  _caretaker_code=$?
  [ $_caretaker_code = 0 ] || "$_caretaker_found" -n true 2>/dev/null || echo "Caretaker: sudo needs a password, which an agent is not asked for. Give your person the command, for a terminal on $(_caretaker_computer)." >&2
  exit $_caretaker_code
fi

# What can be read only once, so that whoever looks into it takes it from the real command.
_caretaker_pipe() { case $1 in - | /dev/stdin | /dev/fd/* | /proc/*/fd/*) return 0 ;; esac; [ -p "$1" ]; }

# A number that the caller did not open: a file it hands on may come through any other.
_caretaker_free() {
  for _caretaker_input in 3 4 5 6 7 8 9; do ( eval "exec <&$_caretaker_input" ) 2>/dev/null || return 0; done
}

# In a session of its own, so that a caller's time limit does not end it while it holds the keychain.
_caretaker_apart() {
  _caretaker_found=
  _caretaker_next ''
  [ -n "$_caretaker_found" ] || _caretaker_start "$@"
  # a shell without job control gives a program behind it /dev/null, unless the input is carried over by another number
  _caretaker_mark security "$_caretaker_found"
  _caretaker_free
  eval "exec $_caretaker_input<&0"
  eval "perl -e 'use POSIX; POSIX::setsid(); exec @ARGV or exit 127' \"\$_caretaker_found\" \"\$@\" <&$_caretaker_input $_caretaker_input<&- &"
  _caretaker_child=$!
  trap 'exit 143' TERM
  trap 'exit 130' INT
  trap 'exit 129' HUP
  wait $_caretaker_child
  exit
}

if [ $_caretaker_name = security ]; then
  _caretaker_caller=$(ps -o comm= -p $PPID 2>/dev/null)
  case ${_caretaker_caller##*/} in
    claude | claude.exe | codex | copilot)
      if osascript -l JavaScript -e 'ObjC.import("Security"); var s = Ref(); $.SecKeychainGetStatus($(), s) === 0 && (s[0] & 1) ? "open" : "closed"' 2>/dev/null | grep -qx open; then
        _caretaker_apart "$@"
      fi
      echo 'security: SecKeychain: User interaction is not allowed. (the login keychain is closed; only the person opens it)' >&2
      exit 36 ;;
  esac
fi

# A program that calls docker itself knows its containers. What a shell, make or a program that only starts another
# one calls is what somebody wrote. A script's own name says nothing, so the program that runs it is asked for.
case $_caretaker_name in
  docker | docker-compose)
    [ "${CARETAKER_GUARD_SHELL:-}" != $$ ] || _caretaker_shell=1
    _caretaker_caller=
    [ ! -e /proc/$PPID/exe ] || _caretaker_caller=$(readlink /proc/$PPID/exe 2>/dev/null)
    [ -n "$_caretaker_caller" ] || _caretaker_caller=$(ps -o comm= -p $PPID 2>/dev/null)
    _caretaker_caller=${_caretaker_caller% (deleted)}
    case ${_caretaker_shell:-}:${_caretaker_caller##*/} in
      1:* | *sh | *:busybox | *xargs | *:make | *:gmake | *:timeout | *:env | *:nohup | *:nice | *:setsid | *:stdbuf | *:flock | *:time | *:watch | *:parallel) ;;
      *) _caretaker_start "$@" ;;
    esac ;;
esac

_caretaker_ask "$_caretaker_name" "$@"

case $_caretaker_name in docker | docker-compose) . "$_caretaker_guard/record.sh" ;; esac
[ $_caretaker_name != security ] || [ $_caretaker_mac = 0 ] || _caretaker_apart "$@"
_caretaker_start "$@"
