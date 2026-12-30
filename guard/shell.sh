# Read by sh, bash 3.2 and zsh before an agent's command. docs/guards.md, part 2. It starts no program.
[ -n "${LC_CARETAKER:-}${CLAUDE_CODE_SESSION_ID:-}${CODEX_THREAD_ID:-}${COPILOT_AGENT_SESSION_ID:-}${LEASE_RUN:-}" ] || return 0
[ -s "$HOME/.oma/caretaker/data/guard/rules" ] || return 0
[ "${CARETAKER_GUARD:-}" != off ] || return 0

_caretaker_guard=$HOME/.oma/caretaker/guard
_caretaker_data=$HOME/.oma/caretaker/data/guard

_caretaker_session=${CLAUDE_CODE_SESSION_ID:-${CODEX_THREAD_ID:-${COPILOT_AGENT_SESSION_ID:-}}}
_caretaker_own=${_caretaker_session:+${T3CODE_THREAD_ID:-$_caretaker_session}}
if [ -n "$_caretaker_own" ]; then
  # a shell of another conversation than the one that started it: that one is its parent
  if [ -n "${LC_CARETAKER:-}" ] && [ "$LC_CARETAKER" != "$_caretaker_own" ] && [ "$LC_CARETAKER" != "$_caretaker_session" ] && [ "$LC_CARETAKER" != check ]; then
    _caretaker_line="$_caretaker_own	$LC_CARETAKER"
    _caretaker_there=
    if [ -f "$_caretaker_data/nested" ] && [ -r "$_caretaker_data/nested" ]; then
      while IFS= read -r _caretaker_read; do
        [ "$_caretaker_read" != "$_caretaker_line" ] || _caretaker_there=1
      done <"$_caretaker_data/nested"
    fi
    [ -n "$_caretaker_there" ] || { printf '%s\n' "$_caretaker_line" >>"$_caretaker_data/nested"; } 2>/dev/null || :
    unset _caretaker_line _caretaker_there _caretaker_read
  fi
  LC_CARETAKER=$_caretaker_own
  export LC_CARETAKER
  # a Mac hides the marks of its own programs, and a command's shell begins a group of its own
  # dash, which is there on a Mac too, has no OSTYPE
  if [ -d /System/Library ]; then
      _caretaker_now=
      [ -z "${ZSH_VERSION:-}" ] || eval '_caretaker_now=${(%):-%D{%s}}'
      [ -n "$_caretaker_now" ] || _caretaker_now=$(date +%s)
      { printf '%s\t%s\t%s\n' "$$" "$_caretaker_now" "$LC_CARETAKER" >>"$_caretaker_data/shells-$(date -u +%Y-%m-%d)"; } 2>/dev/null || :
      unset _caretaker_now
  fi
  [ -e "$_caretaker_data/seen/$_caretaker_session" ] || { printf '' >"$_caretaker_data/seen/$_caretaker_session"; } 2>/dev/null || :
elif [ -n "${LC_CARETAKER:-}" ] && [ -n "${SSH_CONNECTION:-}" ]; then
  # once a day, over ssh alone: that the guard is reached there
  [ -n "$(find "$_caretaker_data/seen/ssh" -mtime -1 2>/dev/null)" ] || { printf '' >"$_caretaker_data/seen/ssh"; } 2>/dev/null || :
fi
unset _caretaker_own _caretaker_session

# A shell may run its last command in its own place. The program that starts then has this number, and its parent is
# whoever started the shell: pass.sh knows a shell's command by it.
CARETAKER_GUARD_SHELL=$$
export CARETAKER_GUARD_SHELL

# A name is taken only where its program is, so that asking whether it is there gets the true answer. Each such name
# has a folder of its own in only/; rm, mv and kill are everywhere and lie in bin/.
_caretaker_has() {
  _caretaker_rest=$PATH:
  # a login shell of macOS adds these after this file was read
  [ -z "$_caretaker_mac" ] || _caretaker_rest=$_caretaker_rest/usr/local/bin:/opt/homebrew/bin:
  while [ -n "$_caretaker_rest" ]; do
    _caretaker_at=${_caretaker_rest%%:*}
    _caretaker_rest=${_caretaker_rest#*:}
    case $_caretaker_at in '' | "$_caretaker_guard"/*) continue ;; esac
    [ ! -x "$_caretaker_at/$1" ] || return 0
  done
  return 1
}

_caretaker_mac=
case ${CARETAKER_GUARD_SYSTEM:-} in Darwin) _caretaker_mac=1 ;; '') [ ! -d /System/Library ] || _caretaker_mac=1 ;; esac

_caretaker_path=$_caretaker_guard/bin
for _caretaker_one in pkill killall docker docker-compose; do
  ! _caretaker_has $_caretaker_one || _caretaker_path=$_caretaker_path:$_caretaker_guard/only/$_caretaker_one
done
if [ -n "$_caretaker_mac" ]; then
  for _caretaker_one in security sudo osascript lldb xcrun xctrace swift; do
    ! _caretaker_has $_caretaker_one || _caretaker_path=$_caretaker_path:$_caretaker_guard/only/$_caretaker_one
  done
  # no functions for ssh, scp and sftp: one would stand between $! and an ssh in the background, and a signal to it would miss ssh
  _caretaker_machines=
  if [ -r "$_caretaker_guard/machines.sh" ] && . "$_caretaker_guard/machines.sh" && _caretaker_host_watched "$_caretaker_data"; then
    _caretaker_machines=1
    for _caretaker_one in orb orbctl open ssh scp sftp; do
      ! _caretaker_has $_caretaker_one || _caretaker_path=$_caretaker_path:$_caretaker_guard/only/$_caretaker_one
    done
  fi
fi
case ":$PATH:" in
  ":$_caretaker_path:"*) ;;
  *) PATH=$_caretaker_path:$PATH; export PATH ;;
esac

# an alias of the same name would make the definition below a syntax error
unalias kill pkill killall docker docker-compose rm mv security sudo osascript lldb xcrun xctrace swift orb orbctl open 2>/dev/null || :

_caretaker_kill() {
  if [ -n "${BASH_VERSION:-}${ZSH_VERSION:-}" ]; then builtin kill "$@"; else command kill "$@"; fi
}

# Whether everything this `kill` names is a job of this very shell. dash tells nothing of them in $( ).
_caretaker_own_jobs() {
  _caretaker_jobs="
$(jobs -p 2>/dev/null)
"
  _caretaker_named=
  # one signal may stand in front; what comes after it names what gets it, also when it starts with a dash
  case ${1:-} in
    -s | -n) shift; [ $# = 0 ] || shift ;;
    --) ;;
    -?*) shift ;;
  esac
  [ "${1:-}" != -- ] || shift
  for _caretaker_word in "$@"; do
    case $_caretaker_word in
      %*) _caretaker_named=1 ;;
      *[!0-9]* | '') return 1 ;;
      *) _caretaker_named=1
        case $_caretaker_jobs in *"
$_caretaker_word
"*) ;; *) return 1 ;; esac ;;
    esac
  done
  [ -n "$_caretaker_named" ]
}

kill() {
  # after install/off a shell that is still open only passes on
  if [ ! -e "$_caretaker_guard/off" ] && [ -x "$_caretaker_guard/bin/kill" ] && ! _caretaker_own_jobs "$@"; then
    _caretaker_code=0
    if [ -r "$_caretaker_guard/judge.sh" ]; then
      /bin/sh "$_caretaker_guard/judge.sh" kill "$@" || _caretaker_code=$?
    else
      _caretaker_code=127
    fi
    case $_caretaker_code in
      0) ;;
      3) return 1 ;;
      *) echo "Caretaker's guard did not work, so this command ran without it." >&2
        { printf '%s\t%s\tkill\tjudge.sh ended with %s\n' "$(date +%s)" "${LC_CARETAKER:-}" "$_caretaker_code" >>"$_caretaker_data/faults"; } 2>/dev/null || : ;;
    esac
  fi
  _caretaker_kill "$@"
}

# Claude Code puts its own pkill and rm before ours and they call ours. Elsewhere a login shell of macOS puts /usr/bin first.
if [ -z "${CLAUDECODE:-}" ]; then
  rm() { if [ -x "$_caretaker_guard/bin/rm" ]; then "$_caretaker_guard/bin/rm" "$@"; else command rm "$@"; fi; }
  mv() { if [ -x "$_caretaker_guard/bin/mv" ]; then "$_caretaker_guard/bin/mv" "$@"; else command mv "$@"; fi; }
  if _caretaker_has pkill; then pkill() { if [ -x "$_caretaker_guard/only/pkill/pkill" ]; then "$_caretaker_guard/only/pkill/pkill" "$@"; else command pkill "$@"; fi; }; fi
  if _caretaker_has killall; then killall() { if [ -x "$_caretaker_guard/only/killall/killall" ]; then "$_caretaker_guard/only/killall/killall" "$@"; else command killall "$@"; fi; }; fi
  if [ -n "$_caretaker_mac" ]; then
  # docker too only there: a function stands between $! and the program, so a signal to it would miss docker behind a shell
    # a name with a dash is no function in sh, and a sh that is bash would end at it
    case ${ZSH_VERSION:+zsh}:${BASH_VERSION:+:${SHELLOPTS:-}:} in
      *:posix:*) ;;
      :) ;;
      *) if _caretaker_has docker-compose; then eval 'docker-compose() { if [ -x "$_caretaker_guard/only/docker-compose/docker-compose" ]; then "$_caretaker_guard/only/docker-compose/docker-compose" "$@"; else command docker-compose "$@"; fi; }'; fi ;;
    esac
    if _caretaker_has docker; then docker() { if [ -x "$_caretaker_guard/only/docker/docker" ]; then "$_caretaker_guard/only/docker/docker" "$@"; else command docker "$@"; fi; }; fi
    if _caretaker_has security; then security() { if [ -x "$_caretaker_guard/only/security/security" ]; then "$_caretaker_guard/only/security/security" "$@"; else command security "$@"; fi; }; fi
    if _caretaker_has sudo; then sudo() { if [ -x "$_caretaker_guard/only/sudo/sudo" ]; then "$_caretaker_guard/only/sudo/sudo" "$@"; else command sudo "$@"; fi; }; fi
    if _caretaker_has osascript; then osascript() { if [ -x "$_caretaker_guard/only/osascript/osascript" ]; then "$_caretaker_guard/only/osascript/osascript" "$@"; else command osascript "$@"; fi; }; fi
    if _caretaker_has lldb; then lldb() { if [ -x "$_caretaker_guard/only/lldb/lldb" ]; then "$_caretaker_guard/only/lldb/lldb" "$@"; else command lldb "$@"; fi; }; fi
    if _caretaker_has xcrun; then xcrun() { if [ -x "$_caretaker_guard/only/xcrun/xcrun" ]; then "$_caretaker_guard/only/xcrun/xcrun" "$@"; else command xcrun "$@"; fi; }; fi
    if _caretaker_has xctrace; then xctrace() { if [ -x "$_caretaker_guard/only/xctrace/xctrace" ]; then "$_caretaker_guard/only/xctrace/xctrace" "$@"; else command xctrace "$@"; fi; }; fi
    if _caretaker_has swift; then swift() { if [ -x "$_caretaker_guard/only/swift/swift" ]; then "$_caretaker_guard/only/swift/swift" "$@"; else command swift "$@"; fi; }; fi
    if [ -n "$_caretaker_machines" ]; then
      if _caretaker_has orb; then orb() { if [ -x "$_caretaker_guard/only/orb/orb" ]; then "$_caretaker_guard/only/orb/orb" "$@"; else command orb "$@"; fi; }; fi
      if _caretaker_has orbctl; then orbctl() { if [ -x "$_caretaker_guard/only/orbctl/orbctl" ]; then "$_caretaker_guard/only/orbctl/orbctl" "$@"; else command orbctl "$@"; fi; }; fi
      if _caretaker_has open; then open() { if [ -x "$_caretaker_guard/only/open/open" ]; then "$_caretaker_guard/only/open/open" "$@"; else command open "$@"; fi; }; fi
    fi
  fi
fi
