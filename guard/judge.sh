#!/bin/sh
# judge.sh <command> <arguments>: may this command of an agent run? docs/guards.md, parts 3 and 4.
# judge.sh machines <command> <arguments>: would it start virtual machines that are off? docs/guards.md, part 10.
# judge.sh once <folder> <command> <arguments>: what would it end, as the text for the person's yes? docs/guards.md, part 11.
# 3 and a refusal on the error output: no. Everything else lets the command go on.
# what this changes for itself goes back before docker is asked: its files may read any variable
_caretaker_given=$PATH
_caretaker_given_lc=${LC_ALL-}
_caretaker_given_lc_set=${LC_ALL+1}
PATH=/usr/bin:/bin:/usr/sbin:/sbin:$PATH
export LC_ALL=C
_caretaker_nl='
'

_caretaker_command=$1
[ $# -gt 0 ] && shift
_caretaker_about=$_caretaker_command
_caretaker_once=
if [ "$_caretaker_about" = once ]; then _caretaker_once=$1 _caretaker_about=$2; shift; fi
if [ "$_caretaker_about" = machines ] || [ -n "$_caretaker_once" ]; then _caretaker_command=${1:-}; [ $# = 0 ] || shift; fi
[ "${CARETAKER_GUARD:-}" = off ] && exit 0

_caretaker_here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P) || exit 2
_caretaker_data=${_caretaker_here%/*}/data/guard
[ ! -e "$_caretaker_here/off" ] || exit 0
[ -r "$_caretaker_data/rules" ] || exit 0
on() { grep -qx "$1" "$_caretaker_data/rules"; }

# without starting `uname`
_caretaker_mac=0
case ${CARETAKER_GUARD_SYSTEM:-} in
  Darwin) _caretaker_mac=1 ;;
  '') [ ! -d /System/Library ] || _caretaker_mac=1 ;;
esac
_caretaker_tab=$(printf '\t')

# whose shell asks: a session's mark, ssh's or a job's. A thread of T3 alone is a person in a terminal.
_caretaker_me=
for _caretaker_id in "${LC_CARETAKER:-}" "${CLAUDE_CODE_SESSION_ID:-}" "${CODEX_THREAD_ID:-}" "${COPILOT_AGENT_SESSION_ID:-}" "${LEASE_RUN:+job:$LEASE_RUN}"; do
  [ -z "$_caretaker_id" ] || _caretaker_me="$_caretaker_me $_caretaker_id"
done
[ -n "$_caretaker_me" ] || exit 0
[ -z "${T3CODE_THREAD_ID:-}" ] || _caretaker_me="$_caretaker_me $T3CODE_THREAD_ID"
_caretaker_first=${_caretaker_me# }
_caretaker_first=${_caretaker_first%% *}

case $_caretaker_about in
  machines) [ $_caretaker_mac = 1 ] && on machines || exit 0 ;;
  kill | pkill | killall) on programs || exit 0 ;;
  docker | docker-compose) on programs || exit 0 ;;
  rm | mv) on folders || exit 0 ;;
  security | lldb | xcrun | xctrace | swift | osascript) [ $_caretaker_mac = 1 ] && on windows || exit 0 ;;
  *) exit 0 ;;
esac

# What pass.sh said on the error output, which is hidden while Docker is asked.
circle() {
  printf 'Caretaker: %s was not started: it came back to the guard 10 times in one chain, so two wrappers of that name call each other.\n' "$_caretaker_command" >&2
  exit 4
}

# The computer as Caretaker calls it, since whoever reads a command may sit at another one. The service writes the name.
computer() {
  _caretaker_computer_=
  [ ! -r "$_caretaker_data/name" ] || IFS= read -r _caretaker_computer_ <"$_caretaker_data/name"
  [ -n "$_caretaker_computer_" ] || { _caretaker_computer_=$(uname -n); _caretaker_computer_=${_caretaker_computer_%%.*}; }
  printf '%s' "$_caretaker_computer_"
}

# Where a page for the person's yes is set up: how to get it. docs/guards.md, part 11.
page_for() { [ ! -s "$_caretaker_data/once" ] || printf 'your person can agree to it on their page: caretaker guard ask -- %s' "$1"; }
# handed_over <command>: the way over the page first, then the command for a terminal
handed_over() {
  _caretaker_way=$(page_for "$1")
  if [ -n "$_caretaker_way" ]; then printf '%s. Or give them' "$_caretaker_way"; else printf 'give your person'; fi
  printf ' this command, for a terminal on %s: %s' "$(computer)" "$1"
}

# Kept for 7 days, without the command line: many commands hide their error output.
refuse() {
  printf 'Caretaker: %s\n' "$2" >&2
  printf '%s\t%s\t%s\t%s\n' "$(date +%s)" "$_caretaker_first" "$_caretaker_command" "$1" 2>/dev/null >>"$_caretaker_data/refused"
  exit 3
}

_caretaker_work=
# A script may have removed the folder that its TMPDIR names, so the account's own and /tmp are tried next. A read-only
# sandbox of Codex leaves no temporary folder, and on Linux /dev/shm alone. Without any the caller refuses.
work_in() { mktemp -d "${1%/}/caretaker-judge.XXXXXX" 2>/dev/null; }

other_work() {
  if [ $_caretaker_mac = 1 ]; then
    _caretaker_found=$(getconf DARWIN_USER_TEMP_DIR 2>/dev/null) && [ -n "$_caretaker_found" ] && work_in "$_caretaker_found" && return 0
  fi
  work_in /tmp || work_in /dev/shm
}

start_work() {
  [ -n "$_caretaker_work" ] && return 0
  _caretaker_work=$(work_in "${TMPDIR:-/tmp}" || other_work) || { _caretaker_work=; return 1; }
  trap '/bin/rm -rf "$_caretaker_work"' EXIT
  trap 'exit 2' HUP INT TERM
  mkfifo "$_caretaker_work/limit" 2>/dev/null
}

# A word as a shell reads it back, so that an offered command can be pasted.
quote() {
  case $1 in
    '' | *[!A-Za-z0-9_./:=@%+,-]*) ;;
    *) printf '%s' "$1"; return ;;
  esac
  _caretaker_rest_=$1 _caretaker_quoted_="'"
  while :; do
    case $_caretaker_rest_ in *\'*) _caretaker_quoted_=$_caretaker_quoted_${_caretaker_rest_%%\'*}"'\\''"; _caretaker_rest_=${_caretaker_rest_#*\'} ;; *) break ;; esac
  done
  printf '%s' "$_caretaker_quoted_$_caretaker_rest_'"
}

quoted_words() {
  _caretaker_words_=
  for _caretaker_word_ in "$@"; do _caretaker_words_="$_caretaker_words_ $(quote "$_caretaker_word_")"; done
  printf '%s' "${_caretaker_words_# }"
}

# run in the background by `within`, so that the changes end with it
caller() {
  PATH=$_caretaker_given
  if [ -n "$_caretaker_given_lc_set" ]; then LC_ALL=$_caretaker_given_lc; else unset LC_ALL; fi
  # a script of the name may hand on to the guard's own command: told that this one was asked about, it passes on (pass.sh)
  case ${1##*/} in docker | docker-compose) [ "$(head -c 2 "$1" 2>/dev/null)" != '#!' ] || { CARETAKER_GUARD_PASSED="${1##*/}:${1%/*}"; export CARETAKER_GUARD_PASSED; } ;; esac
  exec "$@"
}

# within <file> <program> <arguments>: what it printed, or a failure after 5 seconds. `timeout` is not everywhere.
# The pipe closes when the sleep ends. Only -9 ends the two helpers: a new shell can lose any other signal before its
# own trap stands, and then a quick answer takes the whole 5 seconds.
within() {
  _caretaker_into=$1
  shift
  "$@" >"$_caretaker_into" 2>/dev/null &
  _caretaker_asked=$!
  ( read -r _caretaker_over <"$_caretaker_work/limit"; kill -9 $_caretaker_asked ) >/dev/null 2>&1 &
  _caretaker_watch=$!
  sleep 5 >"$_caretaker_work/limit" 2>/dev/null &
  _caretaker_sleeper=$!
  wait $_caretaker_asked 2>/dev/null
  _caretaker_answered=$?
  # the watcher first, or the end of the sleep would let it end a number that is free again
  kill -9 $_caretaker_watch 2>/dev/null
  wait $_caretaker_watch 2>/dev/null
  kill -9 $_caretaker_sleeper 2>/dev/null
  wait $_caretaker_sleeper 2>/dev/null
  return $_caretaker_answered
}

# A path from the root with every link resolved; nothing when there is no such folder to ask, as in one that is gone.
real() {
  _caretaker_found=$(CDPATH= cd -- "$1" 2>/dev/null && pwd -P) || return 1
  case $_caretaker_found in /*) printf '%s\n' "$_caretaker_found" ;; *) return 1 ;; esac
}

# The working copy the agent stands in, when it is a linked one; a main folder says nothing.
linked_copy() {
  _caretaker_at=$(real .) || return 0
  while [ -n "$_caretaker_at" ]; do
    if [ -e "$_caretaker_at/.git" ]; then
      [ -f "$_caretaker_at/.git" ] && grep -q '^gitdir:.*/worktrees/' "$_caretaker_at/.git" && printf '%s\n' "$_caretaker_at"
      return 0
    fi
    _caretaker_at=${_caretaker_at%/*}
  done
}

# The repository the agent stands in: its own folder, or the main one behind a linked copy.
repository() {
  _caretaker_at=$(real .) || return 0
  while [ -n "$_caretaker_at" ]; do
    if [ -d "$_caretaker_at/.git" ]; then printf '%s\n' "$_caretaker_at"; return 0; fi
    if [ -f "$_caretaker_at/.git" ]; then
      sed -n 's|^gitdir: \(.*\)/\.git/worktrees/.*|\1|p' "$_caretaker_at/.git"
      return 0
    fi
    _caretaker_at=${_caretaker_at%/*}
  done
}

# The conversations that are this agent's: itself and every child, however deep.
mine() {
  cat "$_caretaker_data/conversations" "$_caretaker_data/nested" 2>/dev/null | awk -F '\t' -v me="$_caretaker_me" '
    BEGIN { n = split(me, a, " "); for (i = 1; i <= n; i++) own[a[i]] = 1 }
    $1 != "" && $2 != "" { child[++c] = $1; parent[c] = $2 }
    END { do { more = 0; for (i = 1; i <= c; i++) if ((parent[i] in own) && !(child[i] in own)) { own[child[i]] = 1; more = 1 } } while (more)
      for (id in own) printf "%s ", id }'
}

# ---- programs: docs/guards.md, part 3 ----

_caretaker_not_listed='nothing was ended. The list of programs did not come, so nobody knows whose they are. Try again.'
_caretaker_no_folder='nothing was ended. There is no folder this command may write to, as in a read-only sandbox, so the guard cannot find out whose these programs are. Leave them, or tell your person.'

# Every program: number, parent, group, user, terminal, how long it runs, command; then the marks of those that show any.
list_programs() {
  # `ps` says how long each runs, so the clock is read beside it: what comes after may take seconds on a busy computer
  _caretaker_listed_at=$(date +%s)
  within "$_caretaker_work/ps" ps -A -ww -o pid= -o ppid= -o pgid= -o uid= -o tty= -o etime= -o args= || return 1
  [ -s "$_caretaker_work/ps" ] || return 1
  sed 's/^/A /' "$_caretaker_work/ps" >"$_caretaker_work/list" || return 1
  if [ $_caretaker_mac = 1 ]; then
    within "$_caretaker_work/env" ps -E -A -ww -o pid= -o command= || return 1
    # the environment stands behind the arguments, which may name any mark: cut them off first
    awk '
      NR == FNR { pid = $1; line = $0; sub(/^ *[0-9]+ +[0-9]+ +[0-9]+ +[0-9]+ +[^ ]+ +[^ ]+ /, "", line); args[pid] = line; next }
      { pid = $1; line = $0; sub(/^ *[0-9]+ /, "", line)
        if (!(pid in args) || index(line, args[pid]) != 1) next
        n = split(substr(line, length(args[pid]) + 1), word, " ")
        for (i = 1; i <= n; i++) if (word[i] ~ /^(T3CODE_THREAD_ID|LC_CARETAKER|CLAUDE_CODE_SESSION_ID|CODEX_THREAD_ID|COPILOT_AGENT_SESSION_ID|LEASE_RUN)=/) print "M", pid, word[i] }
    ' "$_caretaker_work/ps" "$_caretaker_work/env" >>"$_caretaker_work/list" || return 1
  else
    # grep ends with 2 for the programs it may not read, so only its being ended counts
    within "$_caretaker_work/env" grep -a -z -H -E '^(T3CODE_THREAD_ID|LC_CARETAKER|CLAUDE_CODE_SESSION_ID|CODEX_THREAD_ID|COPILOT_AGENT_SESSION_ID|LEASE_RUN)=' /proc/[0-9]*/environ
    [ $? -le 2 ] || return 1
    tr '\0' '\n' <"$_caretaker_work/env" | sed -n 's|^/proc/\([0-9]*\)/environ:|M \1 |p' >>"$_caretaker_work/list" || return 1
  fi
  if [ -r "$_caretaker_data/programs" ]; then sed 's/^/R /' "$_caretaker_data/programs" >>"$_caretaker_work/list" || return 1; fi
  for _caretaker_file in "$_caretaker_data"/shells-*; do
    if [ -r "$_caretaker_file" ]; then sed 's/^/S /' "$_caretaker_file" >>"$_caretaker_work/list" || return 1; fi
  done
  return 0
}

# classify <numbers>: a line for each that runs: number, own|other|nobody, its name, what it is.
classify() {
  awk -v ask="$1" -v me="$(mine)" -v self=$$ -v uid="$(id -u)" -v mac=$_caretaker_mac -v now="$_caretaker_listed_at" '
    function base(p) { sub(/.*\//, "", p); return p }
    function agent(p,   w, n, first, second) {
      n = split(args[p], w, " "); first = base(w[1]); if (first in names) return names[first]
      second = n > 1 ? base(w[2]) : ""; return (second in scripts) ? scripts[second] : "" }
    function yes(c,   r) { r = c; sub(/^job:/, "", r); return (c in own) }
    # the conversation that the marks of this one program name: "" when they name none
    function marked(p) {
      if (m[p, "T3CODE_THREAD_ID"] != "") {
        if (agent(p) == "" && !session(p) && !below_agent(p)) return "person"
        return m[p, "T3CODE_THREAD_ID"] }
      if (agent(p) == "") {
        if (m[p, "CLAUDE_CODE_SESSION_ID"] != "") return m[p, "CLAUDE_CODE_SESSION_ID"]
        if (m[p, "CODEX_THREAD_ID"] != "") return m[p, "CODEX_THREAD_ID"]
        if (m[p, "COPILOT_AGENT_SESSION_ID"] != "") return m[p, "COPILOT_AGENT_SESSION_ID"] }
      if (m[p, "LEASE_RUN"] != "") return "job:" m[p, "LEASE_RUN"]
      return m[p, "LC_CARETAKER"] }
    function session(p) { return m[p, "CLAUDE_CODE_SESSION_ID"] m[p, "CODEX_THREAD_ID"] m[p, "COPILOT_AGENT_SESSION_ID"] != "" }
    function below_agent(p,   q, i) { for (q = up[p]; q > 1 && (q in up) && i++ < 64; q = up[q]) if (agent(q) != "") return 1; return 0 }
    # rows 4 to 6: who this program is, itself or by the nearest parent
    function named(p,   q, i, c) {
      for (q = p; q > 1 && (q in up) && i++ < 64; q = up[q]) {
        # nothing above the asking agent says more than that the program stands below it
        if (q == asking && q != p && agent(q) != "codex") return mine_first
        c = marked(q); if (c != "") return c }
      if ((p in rec_at) && rec_at[p] - started[p] < 3 && started[p] - rec_at[p] < 3) return rec_of[p]
      return "" }
    BEGIN {
      split("claude codex copilot", w, " "); for (i in w) names[w[i]] = w[i]
      names["cursor-agent"] = "cursor"; names["Cursor"] = "cursor"; names["antigravity"] = "antigravity"; names["Antigravity"] = "antigravity"
      scripts["codex"] = "codex"; scripts["codex.js"] = "codex"; scripts["copilot"] = "copilot"; scripts["npm-loader.js"] = "copilot"
      n = split(me, w, " "); for (i = 1; i <= n; i++) own[w[i]] = 1; mine_first = w[1] }
    $1 == "A" { p = $2; up[p] = $3; group[p] = $4; user[p] = $5; tty[p] = $6
      t = $7; days = 0; if (split(t, d, "-") == 2) { days = d[1]; t = d[2] }
      k = split(t, clock, ":"); age = 0; for (i = 1; i <= k; i++) age = age * 60 + clock[i]
      started[p] = now - age - days * 86400
      line = $0; sub(/^A +[0-9]+ +[0-9]+ +[0-9]+ +[0-9]+ +[^ ]+ +[^ ]+ /, "", line); args[p] = line; mates[$4] = mates[$4] " " p; next }
    $1 == "M" { v = $0; sub(/^M [0-9]+ /, "", v); e = index(v, "="); m[$2, substr(v, 1, e - 1)] = substr(v, e + 1); next }
    $1 == "R" { rec_at[$2] = $3; rec_of[$2] = $4; next }
    $1 == "S" { shell_at[$2] = $3; shell_of[$2] = $4; next }
    END {
      j = 0
      for (q = self; q > 1 && (q in up) && j++ < 64; q = up[q]) { above[q] = 1; if (asking == "" && agent(q) != "") asking = q }
      n = split(ask, a, " ")
      for (i = 1; i <= n; i++) {
        p = a[i]
        if (!(p in up)) { print p "\tunlisted\t?\tnot known"; continue }
        words = split(args[p], w, " "); name = base(w[1])
        if (user[p] != uid) { print p "\tother\t" name "\tanother user"; continue }
        if (mac == 1 && name == "security") { print p "\tother\t" name "\ta password question; ending it would close the login keychain"; continue }
        stands = 0
        j = 0
        if (asking != "") for (q = asking; q > 1 && (q in up) && j++ < 256; q = up[q]) if (q == p) stands = 1
        if (stands) { print p "\tother\t" name "\tthe agent itself"; continue }
        c = named(p)
        if (c == "") { k = split(mates[group[p]], g, " "); for (x = 1; x <= k && c == ""; x++) c = named(g[x]) }
        if (c == "" && mac == 1 && (group[p] in shell_at) && started[p] >= shell_at[group[p]] - 2 && started[p] <= shell_at[group[p]] + 60) c = shell_of[group[p]]
        if (c == "") print p "\tnobody\t" name "\t" (tty[p] ~ /^\?/ ? "" : "terminal")
        else if (c == "person") print p "\tother\t" name "\ta person in a terminal"
        else if (c in own) print p "\town\t" name "\t"
        else print p "\tother\t" name "\t" (c ~ /^job:/ ? "another job" : "another conversation")
      }
    }' "$_caretaker_work/list"
}

# Rows 9 and 10, for one that nothing names: is it at work in this session's scratch or working copy?
left_over() {
  if [ $_caretaker_mac = 1 ]; then
    within "$_caretaker_work/open" /usr/sbin/lsof -n -P -w -a -p "$1" -d cwd,0-99 -Fn || :
    sed -n 's/^n//p' "$_caretaker_work/open" >"$_caretaker_work/paths"
    _caretaker_cwd=$(within "$_caretaker_work/cwd" /usr/sbin/lsof -n -P -w -a -p "$1" -d cwd -Fn && sed -n 's/^n//p' "$_caretaker_work/cwd")
    _caretaker_service=
  else
    _caretaker_cwd=$(readlink "/proc/$1/cwd" 2>/dev/null)
    for _caretaker_fd in /proc/"$1"/fd/*; do readlink "$_caretaker_fd" 2>/dev/null; done >"$_caretaker_work/paths"
    printf '%s\n' "$_caretaker_cwd" >>"$_caretaker_work/paths"
    _caretaker_service=$(sed -n 's|.*/\([^/]*\.service\)$|\1|p' "/proc/$1/cgroup" 2>/dev/null)
    case $_caretaker_service in user@*) _caretaker_service= ;; esac
    [ "$_caretaker_service" != "$(sed -n 's|.*/\([^/]*\.service\)$|\1|p' /proc/$$/cgroup 2>/dev/null)" ] || _caretaker_service=
  fi
  [ -z "$_caretaker_service" ] || { printf 'the service %s\n' "${_caretaker_service%.service}"; return 1; }
  for _caretaker_session in "${CLAUDE_CODE_SESSION_ID:-}" "${CODEX_THREAD_ID:-}"; do
    [ -z "$_caretaker_session" ] || ! grep -q "tmp/claude-[^/]*/[^/]*/$_caretaker_session/" "$_caretaker_work/paths" || return 0
  done
  _caretaker_copy=$(linked_copy)
  if [ -n "$_caretaker_copy" ]; then case $_caretaker_cwd/ in "$_caretaker_copy"/*) return 0 ;; esac; fi
  if on only_agents; then
    _caretaker_repo=$(repository)
    if [ -n "$_caretaker_repo" ]; then case $_caretaker_cwd/ in "$_caretaker_repo"/*) return 0 ;; esac; fi
  fi
  return 1
}

# A number that no line of the list has, and that runs: a thread of a program, or one that just began.
# Only a thread of the agent's own program is known to be its own.
unlisted() {
  kill -0 "$1" 2>/dev/null || return 1
  [ $_caretaker_mac = 0 ] || return 0
  _caretaker_whole_=$(sed -n 's/^Tgid:[[:space:]]*//p' "/proc/$1/status" 2>/dev/null)
  [ -n "$_caretaker_whole_" ] && [ "$_caretaker_whole_" != "$1" ] || return 0
  case $(classify "$_caretaker_whole_") in *"${_caretaker_tab}own${_caretaker_tab}"*) return 1 ;; esac
}

# judge_programs <numbers> <signal as typed>
judge_programs() {
  list_programs || refuse 'the list of programs did not come' "$_caretaker_not_listed"
  _caretaker_answers=$(classify "$1") || refuse 'the list of programs did not come' "$_caretaker_not_listed"
  _caretaker_asked_for=0
  for _caretaker_pid in $1; do _caretaker_asked_for=$((_caretaker_asked_for + 1)); done
  _caretaker_judged= _caretaker_answered_for=0
  IFS=$_caretaker_nl
  for _caretaker_line in $_caretaker_answers; do
    unset IFS
    _caretaker_answered_for=$((_caretaker_answered_for + 1))
    _caretaker_pid=${_caretaker_line%%"$_caretaker_tab"*} _caretaker_line=${_caretaker_line#*"$_caretaker_tab"}
    _caretaker_whose=${_caretaker_line%%"$_caretaker_tab"*} _caretaker_line=${_caretaker_line#*"$_caretaker_tab"}
    _caretaker_name=${_caretaker_line%%"$_caretaker_tab"*} _caretaker_what=${_caretaker_line#*"$_caretaker_tab"}
    if [ "$_caretaker_whose" = unlisted ]; then
      unlisted "$_caretaker_pid" || continue
      _caretaker_whose=other
    elif [ "$_caretaker_whose" = nobody ]; then
      _caretaker_service=
      if [ "$_caretaker_what" != terminal ] && _caretaker_service=$(left_over "$_caretaker_pid"); then _caretaker_whose=own _caretaker_what=
      elif [ -n "$_caretaker_service" ]; then _caretaker_whose=other _caretaker_what=$_caretaker_service
      else _caretaker_what='nobody knows'; fi
    fi
    _caretaker_judged="$_caretaker_judged$_caretaker_pid$_caretaker_tab$_caretaker_whose$_caretaker_tab$_caretaker_name$_caretaker_tab$_caretaker_what$_caretaker_nl"
  done
  unset IFS
  # a line for each number that was asked about, or the answer is not whole
  [ $_caretaker_answered_for = $_caretaker_asked_for ] || refuse 'the list of programs did not come' "$_caretaker_not_listed"
  _caretaker_judged=${_caretaker_judged%"$_caretaker_nl"}
  [ -z "$_caretaker_once" ] || { found_programs "$1" "$2"; return; }
  [ -n "$_caretaker_judged" ] || return 0
  printf '%s\n' "$_caretaker_judged" | grep -qv "${_caretaker_tab}own${_caretaker_tab}" || return 0

  _caretaker_own=$(printf '%s\n' "$_caretaker_judged" | awk -F '\t' '$2 == "own" { printf " %s", $1 }')
  _caretaker_others=$(printf '%s\n' "$_caretaker_judged" | awk -F '\t' '$2 != "own"' | wc -l | tr -d ' ')
  _caretaker_total=$(printf '%s\n' "$_caretaker_judged" | wc -l | tr -d ' ')
  _caretaker_unknown=$(printf '%s\n' "$_caretaker_judged" | awk -F '\t' '$2 == "nobody"' | wc -l | tr -d ' ')
  if [ "$_caretaker_unknown" = "$_caretaker_total" ]; then
    _caretaker_said=$(printf '%s\n' "$_caretaker_judged" | awk -F '\t' '{ printf "%s%s %s", (NR > 1 ? ", " : ""), $1, $3 }')
    _caretaker_numbers=$(printf '%s\n' "$_caretaker_judged" | awk -F '\t' '{ printf " %s", $1 }')
    refuse 'nobody knows who started it' "nothing was ended. Nothing says who started $_caretaker_said. If it has to go, $(handed_over "kill${2:+ $2}$_caretaker_numbers")"
  fi
  _caretaker_said=$(printf '%s\n' "$_caretaker_judged" | awk -F '\t' '$2 != "own" { if (++n <= 8) printf "%s%s %s (%s)", (n > 1 ? ", " : ""), $1, $3, $4 } END { if (n > 8) printf " and %d more", n - 8 }')
  _caretaker_are=is
  [ "$_caretaker_others" = 1 ] || _caretaker_are=are
  _caretaker_end="Leave them, or tell your person."
  # a page helps only with what a yes may end
  if [ -z "$_caretaker_own" ] && ! printf '%s\n' "$_caretaker_judged" | awk -F '\t' '$4 ~ /^(another user|the agent itself|not known|a password question.*)$/ { found = 1 } END { exit !found }'; then
    _caretaker_way=$(page_for "kill${2:+ $2}$(printf '%s\n' "$_caretaker_judged" | awk -F '\t' '{ printf " %s", $1 }')")
    [ -z "$_caretaker_way" ] || _caretaker_end="$_caretaker_end If it has to go, $_caretaker_way"
  fi
  [ -z "$_caretaker_own" ] || _caretaker_end="End yours alone: kill${2:+ $2}$_caretaker_own"
  refuse "$(printf '%s\n' "$_caretaker_judged" | awk -F '\t' '$2 != "own" { print $4; exit }')" "nothing was ended. $_caretaker_others of these $_caretaker_are not yours: $_caretaker_said. $_caretaker_end"
}

is_signal() {
  case $1 in
    -[0-9]*) case ${1#-} in *[!0-9]*) return 1 ;; esac ;;
    -[A-Z][A-Z]*) case ${1#-} in *[!A-Z0-9+-]*) return 1 ;; esac ;;
    *) return 1 ;;
  esac
}

# "-s TERM" is quoted already
quoted_signal() {
  case $1 in '' | '-s '*) printf '%s' "$1" ;; *) quote "$1" ;; esac
}

do_kill() {
  _caretaker_signal= _caretaker_numbers= _caretaker_groups= _caretaker_plain=0 _caretaker_first_word=1
  while [ $# -gt 0 ]; do
    if [ $_caretaker_plain = 0 ]; then
      case $1 in
        -l | -L | --list | --list=* | --table | -t | --help | --version | -0 | -V) return 0 ;;
        --) _caretaker_plain=1 _caretaker_first_word=0; shift; continue ;;
        -s | -n | --signal)
          [ "${2:-}" != 0 ] || return 0
          _caretaker_signal="-s $(quote "${2:-}")"; _caretaker_first_word=0; shift; [ $# -gt 0 ] && shift; continue ;;
        --signal=0 | -s0) return 0 ;;
        --signal=* | -s?*) _caretaker_signal=$1; _caretaker_first_word=0; shift; continue ;;
      esac
      if [ $_caretaker_first_word = 1 ]; then
        case $1 in -?*) _caretaker_signal=$1; _caretaker_first_word=0; shift; continue ;; esac
      fi
      _caretaker_first_word=0
    fi
    # blanks around a number, or a plus, still name it
    _caretaker_word=$1
    while :; do case $_caretaker_word in [[:space:]]*) _caretaker_word=${_caretaker_word#?} ;; *[[:space:]]) _caretaker_word=${_caretaker_word%?} ;; *) break ;; esac; done
    case $_caretaker_word in +[0-9]*) _caretaker_word=${_caretaker_word#+} ;; esac
    case $_caretaker_word in
      -1) refuse 'every program of the account' 'nothing was ended. -1 is every program of this account. Name the ones that are yours.' ;;
      0) _caretaker_groups="$_caretaker_groups 0" ;;
      -*[!0-9]* | *[!0-9-]* | %* | '') ;;
      -*) _caretaker_groups="$_caretaker_groups ${_caretaker_word#-}" ;;
      *) _caretaker_numbers="$_caretaker_numbers $_caretaker_word" ;;
    esac
    shift
  done
  [ -n "$_caretaker_numbers$_caretaker_groups" ] || return 0
  start_work || refuse 'no folder to write to' "$_caretaker_no_folder"
  if [ -n "$_caretaker_groups" ]; then
    within "$_caretaker_work/groups" ps -A -o pid= -o pgid= -o args= || refuse 'the list of programs did not come' "$_caretaker_not_listed"
    for _caretaker_group in $_caretaker_groups; do
      if [ "$_caretaker_group" = 0 ]; then
        # "kill 0", as in a trap, goes on unless the agent's own program is in that group
        list_programs || refuse 'the list of programs did not come' "$_caretaker_not_listed"
        if awk -v self=$$ '
          function base(p) { sub(/.*\//, "", p); return p }
          $1 == "A" { up[$2] = $3; g[$2] = $4; first[$2] = base($8); second[$2] = base($9) }
          END { for (q = self; q > 1 && (q in up) && i++ < 64; q = up[q])
              if (g[q] == g[self] && (first[q] ~ /^(claude|codex|copilot|cursor-agent|antigravity|Cursor|Antigravity)$/ || second[q] ~ /^(codex|codex\.js|copilot|npm-loader\.js)$/)) exit 0
            exit 1 }' "$_caretaker_work/list"; then
          refuse 'the agent itself' 'nothing was ended. 0 is the group that your own program is in. Name what you started.'
        fi
      else
        _caretaker_numbers="$_caretaker_numbers $(awk -v g="$_caretaker_group" '$2 == g { printf "%s ", $1 }' "$_caretaker_work/groups")"
      fi
    done
  fi
  set -- $_caretaker_numbers
  [ $# -gt 0 ] || return 0
  judge_programs "$*" "$(quoted_signal "$_caretaker_signal")"
}

# Which programs `pkill` or `killall` would reach is asked of `pgrep`, with the same words.
do_pkill() {
  _caretaker_signal=
  if [ $_caretaker_mac = 1 ]; then
    if [ $# -gt 0 ] && is_signal "$1"; then _caretaker_signal=$1; shift; fi
  else
    _caretaker_left=$#
    while [ $_caretaker_left -gt 0 ]; do
      _caretaker_left=$((_caretaker_left - 1))
      _caretaker_word=$1
      shift
      case $_caretaker_word in
        --signal) _caretaker_signal="-${1:-TERM}"; shift; _caretaker_left=$((_caretaker_left - 1)) ;;
        --signal=*) _caretaker_signal="-${_caretaker_word#*=}" ;;
        -e | --echo | -c | --count) ;;
        -h | --help | -V | --version) return 0 ;;
        -[!-]*)
          if is_signal "$_caretaker_word"; then _caretaker_signal=$_caretaker_word; continue; fi
          # -e and -c joined with others, as in -fc: -c would make pgrep print a count
          _caretaker_rest=${_caretaker_word#-} _caretaker_kept=
          while [ -n "$_caretaker_rest" ]; do
            _caretaker_letter=${_caretaker_rest%"${_caretaker_rest#?}"}
            case $_caretaker_letter in
              e | c) ;;
              [dgGPstuUFrOq]) _caretaker_kept=$_caretaker_kept$_caretaker_rest; break ;;
              *) _caretaker_kept=$_caretaker_kept$_caretaker_letter ;;
            esac
            _caretaker_rest=${_caretaker_rest#?}
          done
          [ -z "$_caretaker_kept" ] || set -- "$@" "-$_caretaker_kept" ;;
        *) if is_signal "$_caretaker_word"; then _caretaker_signal=$_caretaker_word; else set -- "$@" "$_caretaker_word"; fi ;;
      esac
    done
  fi
  [ "$_caretaker_signal" != -0 ] || return 0
  # 1: nothing matches; more: the words are wrong, which the program says itself
  _caretaker_found=$(pgrep "$@" 2>/dev/null) || return 0
  judge_found "$_caretaker_found" "$(quoted_signal "$_caretaker_signal")"
}

do_killall() {
  _caretaker_signal= _caretaker_how=-x _caretaker_user= _caretaker_names=
  while [ $# -gt 0 ]; do
    case $1 in
      -l | --list | -V | --version | -help | --help) return 0 ;;
      -s | --signal)
        if [ $_caretaker_mac = 1 ] && [ "$1" = -s ]; then return 0; fi
        _caretaker_signal="-${2:-TERM}"; shift ;;
      -u | --user) _caretaker_user=${2:-}; shift ;;
      -m | -r | --regexp) _caretaker_how= ;;
      -I | --ignore-case) _caretaker_how="$_caretaker_how -i" ;;
      -c) if [ $_caretaker_mac = 1 ]; then _caretaker_names="$_caretaker_names ${2:-}"; shift; fi ;;
      -q | -v | -d | -e | -w | -z | --quiet | --verbose | --exact | --wait | --) ;;
      -*) if is_signal "$1"; then _caretaker_signal=$1; else
          refuse 'a word the guard does not know' "nothing was ended. killall $1 is not known to the guard. pkill -x with the name does the same."
        fi ;;
      *) _caretaker_names="$_caretaker_names $1" ;;
    esac
    shift
  done
  [ "$_caretaker_signal" != -0 ] || return 0
  _caretaker_found=
  if [ -z "$_caretaker_names" ]; then
    [ -z "$_caretaker_user" ] || _caretaker_found=$(pgrep -u "$_caretaker_user" 2>/dev/null)
  else
    set -f
    for _caretaker_name in $_caretaker_names; do
      _caretaker_match=$_caretaker_how
      # the list keeps 15 letters of a name, so a longer one is looked for by how it begins
      if [ ${#_caretaker_name} -gt 15 ]; then
        case $_caretaker_match in -x*) _caretaker_match=${_caretaker_match#-x}; _caretaker_name="^$(printf '%.15s' "$_caretaker_name" | sed 's/[][\.*^$+?(){}|]/\\&/g')" ;; esac
      fi
      _caretaker_found="$_caretaker_found$_caretaker_nl$(pgrep $_caretaker_match ${_caretaker_user:+-u "$_caretaker_user"} -- "$_caretaker_name" 2>/dev/null)"
    done
    set +f
  fi
  _caretaker_found=$(printf '%s\n' "$_caretaker_found" | grep .) || return 0
  judge_found "$_caretaker_found" "$(quoted_signal "$_caretaker_signal")"
}

# Of what pgrep found, the shells that run this very command are left out: their words hold the pattern.
judge_found() {
  start_work || refuse 'no folder to write to' "$_caretaker_no_folder"
  list_programs || refuse 'the list of programs did not come' "$_caretaker_not_listed"
  _caretaker_numbers=$(printf '%s\n' "$1" | awk -v self=$$ '
    function base(p) { sub(/.*\//, "", p); return p }
    NR == FNR { if ($1 == "A") { up[$2] = $3; first[$2] = base($8); second[$2] = base($9) } next }
    !done_ { for (q = self; q > 1 && (q in up) && i++ < 64; q = up[q]) {
          if (first[q] ~ /^(claude|codex|copilot|cursor-agent|antigravity|Cursor|Antigravity)$/ || second[q] ~ /^(codex|codex\.js|copilot|npm-loader\.js)$/) break
          shell[q] = 1 } done_ = 1 }
    { j = 0; for (q = $1; q > 1 && (q in up) && j++ < 256; q = up[q]) if (q == self) next
      if (!($1 in shell)) printf "%s ", $1 }' "$_caretaker_work/list" -) || refuse 'the list of programs did not come' "$_caretaker_not_listed"
  [ -n "$_caretaker_numbers" ] || return 0
  judge_programs "$_caretaker_numbers" "$2"
}

# ---- folders: docs/guards.md, part 4 ----

temporary() {
  case $1 in /tmp | /tmp/* | /private/tmp | /private/tmp/* | /var/tmp | /var/tmp/* | /private/var/tmp | /private/var/tmp/* | /private/var/folders/* | /dev/shm/*) return 0 ;; esac
  [ -n "${TMPDIR:-}" ] || return 1
  _caretaker_root=$(real "$TMPDIR") || return 1
  case $1 in "$_caretaker_root" | "$_caretaker_root"/*) return 0 ;; esac
  return 1
}

# Sets the person's home, as written and with its links followed. A HOME in a temporary folder is made up, as a test's
# is: then it is the account's own, from the system's list of accounts. Without an answer HOME counts as the person's.
persons_home() {
  _caretaker_person=${HOME:-}
  _caretaker_home=$(real "${HOME:-/nowhere}") || _caretaker_home=
  [ -n "$_caretaker_home" ] && temporary "$_caretaker_home" || return 0
  _caretaker_login=$(id -un 2>/dev/null)
  case $_caretaker_login in '' | -* | *[!A-Za-z0-9._@-]*) return 0 ;; esac
  eval "_caretaker_account=~$_caretaker_login"
  case $_caretaker_account in /*) ;; *) return 0 ;; esac
  _caretaker_person=$_caretaker_account
  _caretaker_home=$(real "$_caretaker_account") || _caretaker_home=$_caretaker_account
}

# Every folder that is shared wherever it is looked for, one a line: path, tab, why.
always_shared() {
  if [ -n "$_caretaker_home" ]; then
    printf '%s\tit is your home folder\n' "$_caretaker_home"
    for _caretaker_f in .oma .claude .claude/projects .codex .codex/sessions .copilot .copilot/session-state .cursor .t3 .t3/userdata .t3/worktrees; do
      # asked only where it is a link, as each question starts a shell
      [ ! -L "$_caretaker_home/$_caretaker_f" ] || { _caretaker_found=$(real "$_caretaker_home/$_caretaker_f") && printf '%s\tmany conversations keep their work in it\n' "$_caretaker_found"; }
      printf '%s/%s\tmany conversations keep their work in it\n' "$_caretaker_home" "$_caretaker_f"
    done
  fi
  for _caretaker_f in /tmp /var/tmp /private/tmp /private/var/tmp; do printf '%s\teverything keeps temporary files in it\n' "$_caretaker_f"; done
  [ $_caretaker_mac = 0 ] || account_temporary
}

# The folders that the system gives the account on a Mac, and what TMPDIR names unless it lies inside one of those or of
# the system's own: there a program set it for itself. Without both answers it counts as the account's.
account_temporary() {
  _caretaker_temp_= _caretaker_cache_=
  _caretaker_found=$(getconf DARWIN_USER_TEMP_DIR 2>/dev/null) && [ -n "$_caretaker_found" ] && _caretaker_temp_=$(real "$_caretaker_found")
  _caretaker_found=$(getconf DARWIN_USER_CACHE_DIR 2>/dev/null) && [ -n "$_caretaker_found" ] && _caretaker_cache_=$(real "$_caretaker_found")
  for _caretaker_f in "$_caretaker_temp_" "$_caretaker_cache_"; do
    [ -z "$_caretaker_f" ] || printf '%s\tit is a temporary folder of the account\n' "$_caretaker_f"
  done
  [ -n "${TMPDIR:-}" ] && _caretaker_found=$(real "$TMPDIR") || return 0
  if [ -n "$_caretaker_temp_" ] && [ -n "$_caretaker_cache_" ]; then
    case $_caretaker_found in
      /tmp/?* | /private/tmp/?* | /var/tmp/?* | /private/var/tmp/?* | "$_caretaker_temp_"/?* | "$_caretaker_cache_"/?*) return 0 ;;
    esac
  fi
  printf '%s\tit is a temporary folder of the account\n' "$_caretaker_found"
}

# Whether an entry directly in Claude Code's folder for temporary files is nobody's scratch. A project's folder there is
# named after its whole path, so it begins with "-"; a session's folder is named by its identifier.
nobodys_scratch() {
  case ${1##*/} in -* | ????????-????-????-????-????????????) return 1 ;; esac
  [ -d "$1" ] || return 0
  _caretaker_held=$(find "$1" -name '????????-????-????-????-????????????' 2>/dev/null) || return 1
  [ -z "$_caretaker_held" ]
}

# why_shared <path with every link resolved>: sets `why`.
why_shared() {
  _caretaker_p=$1
  _caretaker_why=$(printf '%s\n' "$_caretaker_shared" | awk -F '\t' -v p="$_caretaker_p" '
    { path = $1; sub(/\/$/, "", path) }
    path == p { print $2; exit }
    p == "/" || index(path, p "/") == 1 { print "it holds " path ": " $2; exit }' -)
  [ -z "$_caretaker_why" ] || return 0
  # scratch: all but what is this session's own
  case $_caretaker_p in
    /tmp/claude-* | /private/tmp/claude-*)
      _caretaker_uid=$(id -u)
      case $_caretaker_p in
        /tmp/claude-"$_caretaker_uid" | /tmp/claude-"$_caretaker_uid"/* | /private/tmp/claude-"$_caretaker_uid" | /private/tmp/claude-"$_caretaker_uid"/*)
          _caretaker_rest=${_caretaker_p#*/tmp/claude-"$_caretaker_uid"}
          _caretaker_rest=${_caretaker_rest#/}
          if [ -z "$_caretaker_rest" ] || ! nobodys_scratch "${_caretaker_p%"$_caretaker_rest"}${_caretaker_rest%%/*}"; then
            case $_caretaker_rest in */*) _caretaker_rest=${_caretaker_rest#*/} ;; *) _caretaker_rest= ;; esac
            case ${_caretaker_rest%%/*} in
              "${CLAUDE_CODE_SESSION_ID:-/}") ;;
              *) _caretaker_why='it is scratch of other sessions' ;;
            esac
            return 0
          fi ;;
      esac ;;
  esac
  temporary "$_caretaker_p" && return 0
  [ -d "$_caretaker_p" ] || return 0
  if [ -d "$_caretaker_p/.git/worktrees" ] && [ -n "$(ls "$_caretaker_p/.git/worktrees" 2>/dev/null)" ]; then _caretaker_why='working copies hang on it'; return 0; fi
  for _caretaker_git in "$_caretaker_p"/*/.git "$_caretaker_p"/*/*/.git; do
    if [ -d "$_caretaker_git/worktrees" ]; then
      [ -z "$(ls "$_caretaker_git/worktrees" 2>/dev/null)" ] || { _caretaker_why="it holds ${_caretaker_git%/.git}, on which working copies hang"; return 0; }
    elif [ -f "$_caretaker_git" ] && grep -q '^gitdir:.*/worktrees/' "$_caretaker_git"; then
      _caretaker_why="it holds the working copy ${_caretaker_git%/.git}"; return 0
    fi
  done
  return 0
}

refuse_folder() {
  _caretaker_verb=removed
  [ "$_caretaker_command" != mv ] || _caretaker_verb=moved
  _caretaker_shown=$1
  [ -z "$_caretaker_person" ] || case $_caretaker_shown in "$_caretaker_person") _caretaker_shown='~ (your home folder)' ;; "$_caretaker_person"/*) _caretaker_shown="~${_caretaker_shown#"$_caretaker_person"}" ;; esac
  _caretaker_again="$_caretaker_command -r"
  [ "$_caretaker_command" = rm ] && _caretaker_again='rm -rf'
    _caretaker_offer=" If all of it is yours, such as a clone you made, give your person this command, for a terminal on $(computer): $_caretaker_again $(quote "$1")"
  [ "$_caretaker_command" != mv ] || _caretaker_offer=" If all of it is yours, such as a clone you made, give your person this command, for a terminal on $(computer): cd $(quote "$(pwd -P)") && mv $_caretaker_typed"
  # nothing is offered that would take the home folder along
  for _caretaker_folder in "$_caretaker_person" "$_caretaker_home"; do
    [ -z "$_caretaker_folder" ] || case $_caretaker_folder/ in "${1%/}"/*) _caretaker_offer= ;; esac
  done
  refuse "shared: $2" "nothing was $_caretaker_verb. $_caretaker_shown is shared: $2. Name what is yours by its own full path; if this path came out of a variable, the variable was empty or wrong.$_caretaker_offer"
}

# one operand: the entry itself, and what it leads to when that is not only a link
check_path() {
  _caretaker_given_path=$1
  _caretaker_s=$_caretaker_given_path
  while :; do case $_caretaker_s in ?*/) _caretaker_s=${_caretaker_s%/} ;; *) break ;; esac; done
  _caretaker_entry=
  case $_caretaker_s in
    /) _caretaker_entry=/ ;;
    . | .. | */. | */..) ;;
    */*) _caretaker_up=${_caretaker_s%/*}; _caretaker_up=$(real "${_caretaker_up:-/}") && _caretaker_entry=${_caretaker_up%/}/${_caretaker_s##*/} ;;
    *) _caretaker_up=$(real .) && _caretaker_entry=${_caretaker_up%/}/$_caretaker_s ;;
  esac
  if [ -n "$_caretaker_entry" ]; then
    why_shared "$_caretaker_entry"
    [ -z "$_caretaker_why" ] || refuse_folder "$_caretaker_entry" "$_caretaker_why"
  fi
  # a link may go; with a slash behind it, what it leads to is meant
  if [ -L "$_caretaker_s" ] && [ "$_caretaker_s" = "$_caretaker_given_path" ]; then return 0; fi
  _caretaker_whole=$(real "$_caretaker_given_path") || return 0
  [ "$_caretaker_whole" != "$_caretaker_entry" ] || return 0
  why_shared "$_caretaker_whole"
  [ -z "$_caretaker_why" ] || refuse_folder "$_caretaker_whole" "$_caretaker_why"
}

judge_folders() {
  _caretaker_typed=$(quoted_words "$@")
  if [ "$_caretaker_command" = rm ]; then
    # without -r or -d it removes no folder
    _caretaker_deep=0
    for _caretaker_a in "$@"; do
      case $_caretaker_a in
        --) break ;;
        --recursive | --dir | -[rRd]* | -*[!-]*[rRd]*) case $_caretaker_a in --recursive | --dir) _caretaker_deep=1 ;; --*) ;; *) _caretaker_deep=1 ;; esac ;;
      esac
    done
    [ $_caretaker_deep = 1 ] || return 0
  fi
  # first where the last operand stands and whether -t names where things go; then each of the others is looked at
  _caretaker_target=0 _caretaker_last=0 _caretaker_shared=
  for _caretaker_pass in 1 2; do
    _caretaker_plain=0 _caretaker_value=0 _caretaker_at=0
    for _caretaker_a in "$@"; do
      _caretaker_at=$((_caretaker_at + 1))
      if [ $_caretaker_value = 1 ]; then _caretaker_value=0; continue; fi
      if [ $_caretaker_plain = 0 ]; then
        case $_caretaker_a in
          --) _caretaker_plain=1; continue ;;
          --target-directory) _caretaker_target=1 _caretaker_value=1; continue ;;
          --target-directory=*) _caretaker_target=1; continue ;;
          --suffix) _caretaker_value=1; continue ;;
          --*) continue ;;
          -?*)
            [ "$_caretaker_command" = mv ] || continue
            _caretaker_rest=${_caretaker_a#-}
            while [ -n "$_caretaker_rest" ]; do
              _caretaker_letter=${_caretaker_rest%"${_caretaker_rest#?}"}
              _caretaker_rest=${_caretaker_rest#?}
              case $_caretaker_letter in
                t) _caretaker_target=1; [ -n "$_caretaker_rest" ] || _caretaker_value=1; break ;;
                S) [ -n "$_caretaker_rest" ] || _caretaker_value=1; break ;;
              esac
            done
            continue ;;
        esac
      fi
      if [ $_caretaker_pass = 1 ]; then _caretaker_last=$_caretaker_at; continue; fi
      # the last operand of `mv` is where things go
      if [ "$_caretaker_command" = mv ] && [ $_caretaker_target = 0 ] && [ $_caretaker_at = $_caretaker_last ]; then continue; fi
      # nothing is asked about a file or what is not there, so those cost nothing more
      [ -d "$_caretaker_a" ] || [ -L "$_caretaker_a" ] || continue
      [ -n "$_caretaker_shared" ] || { persons_home; _caretaker_shared=$({ always_shared; cat "$_caretaker_data/folders" 2>/dev/null; }); }
      check_path "$_caretaker_a"
    done
  done
}

# ---- containers: docs/guards.md, part 3 ----

# whether the person's yes on a page may let it through: docs/guards.md, part 11
_caretaker_agreeable=

# `docker` is the program; `options` are the words before the verb that say which docker is meant, one a line
docker_() {
  set -f
  IFS=$_caretaker_nl
  set -- "$_caretaker_docker" $_caretaker_options "$@"
  unset IFS
  set +f
  within "$_caretaker_work/out" caller "$@"
}

# container <id or name>: prints nothing when it may be touched by _caretaker_verb, else its name and whose it is.
# Who started it last may stop it: a line of `started` counts only while the container's StartedAt is still the one in it.
container() {
  docker_ inspect --type container --format '{{.Id}} {{.State.StartedAt}}{{"\t"}}{{.Name}}{{"\t"}}{{index .Config.Labels "'"$_caretaker_label"'"}}{{"\t"}}{{index .Config.Labels "com.docker.compose.project.working_dir"}}{{"\t"}}{{index .Config.Labels "devcontainer.local_folder"}}{{range .Mounts}}{{if eq .Type "bind"}}{{"\t"}}{{.Source}}{{end}}{{end}}' "$1"
  _caretaker_answered=$?
  if [ $_caretaker_answered != 0 ]; then
    [ $_caretaker_answered != 126 ] || { printf '%s\tcircle\t\n' "$1"; return; }
    docker_ version --format '{{.Server.Version}}' || { printf '%s\tsilent\t\n' "$1"; return; }
    return
  fi
  sed 's/<no value>//g' "$_caretaker_work/out" >"$_caretaker_work/one" || { printf '%s\tsilent\t\n' "$1"; return; }
  awk -F '\t' -v asked="$1" -v mine=" $_caretaker_owned " -v written="$_caretaker_data/containers" -v started="$_caretaker_data/started" -v verb="$_caretaker_verb" -v copy="$_caretaker_copy" -v repo="$_caretaker_repo" '
    function inside(path, root) { return root != "" && path != "" && (path == root || index(path, root "/") == 1) }
    NR == 1 {
      name = $2; sub(/^\//, "", name); owner = $3
      split($1, id, " ")
      while ((getline line < written) > 0) { split(line, w, "\t"); if (w[1] == id[1]) owner = w[2] }
      starter = ""
      if (id[2] != "") while ((getline line < started) > 0) { split(line, s, "\t"); if (s[1] == id[1] && s[5] == id[2]) { starter = s[2]; break } }
      own = starter != "" && index(mine, " " starter " ")
      if (own && (verb == "stop" || verb == "kill" || verb == "restart")) exit
      if (owner != "") { if (!index(mine, " " owner " ")) print name "\t" (own ? "started" : "another") "\t"; exit }
      for (i = 4; i <= NF; i++) if (inside($i, copy)) exit
      if (repo != "") { folders = 0; for (i = 4; i <= NF; i++) if ($i != "") { folders++; if (inside($i, repo)) exit }
        if (!folders && asked == name) exit }
      print name "\t" (own ? "mine" : starter != "" ? "theirs" : "nobody") "\t" ($4 != "" ? $4 : $5) }' "$_caretaker_work/one"
}

# judge_containers <verb> <command for the person> <names, one a line>
judge_containers() {
  _caretaker_verb=$1 _caretaker_told=$2
  set -f
  IFS=$_caretaker_nl
  set -- $3
  unset IFS
  set +f
  [ $# -gt 0 ] || return 0
  _caretaker_label=$(sed -n 's/.*"container_label"[[:space:]]*:[[:space:]]*"\([A-Za-z0-9._-]*\)".*/\1/p' "${_caretaker_here%/*}/config/settings.json" 2>/dev/null)
  _caretaker_label=${_caretaker_label:-caretaker.conversation}
  _caretaker_owned=$(mine)
  _caretaker_copy=$(linked_copy)
  _caretaker_repo=
  ! on only_agents || _caretaker_repo=$(repository)
  [ -z "$_caretaker_once" ] || { found_containers "$_caretaker_verb" "$@"; return; }
  _caretaker_foreign=
  for _caretaker_name in "$@"; do
    _caretaker_one=$(container "$_caretaker_name")
    [ -z "$_caretaker_one" ] || _caretaker_foreign="$_caretaker_foreign$_caretaker_one$_caretaker_nl"
  done
  [ -n "$_caretaker_foreign" ] || return 0
  case $_caretaker_verb in stop | rm | kill) _caretaker_done_=$([ $_caretaker_verb = stop ] && echo stopped || { [ $_caretaker_verb = rm ] && echo removed || echo killed; }) ;; restart) _caretaker_done_=restarted ;; *) _caretaker_done_=stopped ;; esac
  _caretaker_foreign=${_caretaker_foreign%%"$_caretaker_nl"*}
  _caretaker_name=${_caretaker_foreign%%"$_caretaker_tab"*} _caretaker_foreign=${_caretaker_foreign#*"$_caretaker_tab"}
  _caretaker_whose=${_caretaker_foreign%%"$_caretaker_tab"*} _caretaker_folder=${_caretaker_foreign#*"$_caretaker_tab"}
  _caretaker_only='Yours started it last, so you may stop it, but not remove it.'
  if [ -n "$_caretaker_agreeable" ]; then _caretaker_offer="If it has to go, $(handed_over "$_caretaker_told")"
  else _caretaker_offer="If it has to go, give your person this command, for a terminal on $(computer): $_caretaker_told"; fi
  case $_caretaker_whose in
    circle) circle ;;
    silent) _caretaker_said="Docker did not answer, so nobody knows whose $_caretaker_name is. Try again." ;;
    another)
      _caretaker_said="The container $_caretaker_name is another conversation's. Leave it, or tell your person."
      _caretaker_way=
      [ -z "$_caretaker_agreeable" ] || _caretaker_way=$(page_for "$_caretaker_told")
      [ -z "$_caretaker_way" ] || _caretaker_said="$_caretaker_said If it has to go, $_caretaker_way" ;;
    started) _caretaker_said="The container $_caretaker_name was made by another conversation. $_caretaker_only Leave it, or tell your person." _caretaker_whose=another ;;
    mine) _caretaker_said="Nothing says who made the container $_caretaker_name${_caretaker_folder:+, of $_caretaker_folder}. $_caretaker_only $_caretaker_offer" _caretaker_whose=nobody ;;
    theirs) _caretaker_said="Nothing says who made the container $_caretaker_name${_caretaker_folder:+, of $_caretaker_folder}. Another conversation started it last. $_caretaker_offer" _caretaker_whose=nobody ;;
    *) _caretaker_said="Nothing says who started the container $_caretaker_name${_caretaker_folder:+, of $_caretaker_folder}. $_caretaker_offer" ;;
  esac
  refuse "$_caretaker_whose container" "nothing was $_caretaker_done_. $_caretaker_said"
}

_caretaker_no_room='nothing was stopped. There is no room to ask Docker whose these containers are. Try again.'

# the words before the verb that say which docker is meant
do_docker() {
  _caretaker_docker=$(PATH=$_caretaker_given; find_next docker) || return 0
  _caretaker_typed="docker $(quoted_words "$@")"
  _caretaker_options=
  while [ $# -gt 0 ]; do
    case $1 in
      -H | --host | -c | --context | --config | -l | --log-level | --tlscacert | --tlscert | --tlskey) _caretaker_options="$_caretaker_options$1$_caretaker_nl${2:-}$_caretaker_nl"; shift; [ $# -gt 0 ] && shift ;;
      -*) _caretaker_options="$_caretaker_options$1$_caretaker_nl"; shift ;;
      *) break ;;
    esac
  done
  [ $# -gt 0 ] || return 0
  [ "$1" != compose ] || { shift; compose "compose$_caretaker_nl" "$_caretaker_typed" "$@"; return; }
  [ "$1" != container ] || { shift; [ $# -gt 0 ] || return 0; }
  _caretaker_verb=$1
  shift
  case $_caretaker_verb in rm | stop | kill | restart | remove) [ $_caretaker_verb != remove ] || _caretaker_verb=rm ;; *) return 0 ;; esac
  _caretaker_names=
  while [ $# -gt 0 ]; do
    case $_caretaker_verb:$1 in
      stop:-t | stop:--time | stop:--timeout | stop:-s | stop:--signal | restart:-t | restart:--time | restart:--timeout | restart:-s | restart:--signal | kill:-s | kill:--signal) shift ;;
      *:--help) return 0 ;;
      *:-*) ;;
      *) _caretaker_names="$_caretaker_names$1$_caretaker_nl" ;;
    esac
    [ $# -gt 0 ] && shift
  done
  start_work || refuse 'no room' "$_caretaker_no_room"
  case $_caretaker_verb in stop | kill | restart) _caretaker_agreeable=1 ;; esac
  judge_containers $_caretaker_verb "$_caretaker_typed" "$_caretaker_names"
}

do_compose() {
  _caretaker_program=$(PATH=$_caretaker_given; find_next docker-compose) || return 0
  _caretaker_docker=$(PATH=$_caretaker_given; find_next docker) || return 0
  _caretaker_options=
  compose '' "docker-compose $(quoted_words "$@")" "$@"
}

# As in pass.sh: what can be read only once, so that whoever looks into it takes it from the real command.
a_pipe() { case $1 in - | /dev/stdin | /dev/fd/* | /proc/*/fd/*) return 0 ;; esac; [ -p "$1" ]; }
piped() { case $1 in - | /dev/stdin) _caretaker_piped='from standard input' ;; *) ! a_pipe "$1" || _caretaker_piped='through a pipe' ;; esac; }

# compose <"compose" and a line break for `docker compose`, else nothing> <as typed> <its words>
compose() {
  _caretaker_plugin=$1 _caretaker_typed=$2
  shift 2
  # Compose means the project of the folder it is typed in, so the offered command begins there
  _caretaker_typed="cd $(quote "$(pwd -P)") && $_caretaker_typed"
  _caretaker_which= _caretaker_project=${COMPOSE_PROJECT_NAME:-} _caretaker_piped=
  while [ $# -gt 0 ]; do
    case $1 in
      -f | --file | -p | --project-name | --project-directory | --env-file | --profile)
        case $1:${2:-} in
          -f:* | --file:* | --env-file:*) piped "${2:-}" ;;
          -p:* | --project-name:*) _caretaker_project=${2:-} ;;
        esac
        _caretaker_which="$_caretaker_which$1$_caretaker_nl${2:-}$_caretaker_nl"; shift; [ $# -gt 0 ] && shift ;;
      --ansi | --progress | --parallel) shift; [ $# -gt 0 ] && shift ;;
      -*)
        case $1 in
          --file=* | --env-file=*) piped "${1#*=}" ;;
          -f?*) piped "${1#-f}" ;;
          --project-name=*) _caretaker_project=${1#*=} ;;
          -p?*) _caretaker_project=${1#-p} ;;
        esac
        _caretaker_which="$_caretaker_which$1$_caretaker_nl"; shift ;;
      *) break ;;
    esac
  done
  [ $# -gt 0 ] || return 0
  _caretaker_verb=$1
  case $_caretaker_verb in rm | stop | kill | restart | down) ;; *) return 0 ;; esac
  shift
  _caretaker_services=
  while [ $# -gt 0 ]; do
    case $_caretaker_verb:$1 in
      down:-t | down:--timeout | down:--rmi | stop:-t | stop:--timeout | restart:-t | restart:--timeout | kill:-s | kill:--signal) shift ;;
      *:--help) return 0 ;;
      *:-*) ;;
      *) _caretaker_services="$_caretaker_services$1$_caretaker_nl" ;;
    esac
    [ $# -gt 0 ] && shift
  done
  start_work || refuse 'no room' "$_caretaker_no_room"
  set -f
  IFS=$_caretaker_nl
  if [ -n "$_caretaker_piped" ]; then
    # the file is on the input, which stays for the real command: only the project's name says which containers
    unset IFS
    set +f
    [ -n "$_caretaker_project" ] || refuse "compose $_caretaker_piped" "nothing was stopped. The Compose file comes $_caretaker_piped, which the guard leaves to Docker, so it cannot tell which containers these are. Name the project with -p."
    set -f
    IFS=$_caretaker_nl
    set -- "$_caretaker_docker" $_caretaker_options ps -aq --no-trunc --filter "label=com.docker.compose.project=$_caretaker_project"
  elif [ -n "$_caretaker_plugin" ]; then
    set -- "$_caretaker_docker" $_caretaker_options compose $_caretaker_which ps -aq --no-trunc $_caretaker_services
  else
    set -- "$_caretaker_program" $_caretaker_which ps -aq --no-trunc $_caretaker_services
  fi
  unset IFS
  set +f
  within "$_caretaker_work/ids" caller "$@" </dev/null || { [ $? != 126 ] || circle; false; } || refuse 'docker did not answer' "nothing was stopped. Docker did not say which containers these are, so nobody knows whose they are. Try again."
  [ -s "$_caretaker_work/ids" ] || return 0
  judge_containers $_caretaker_verb "$_caretaker_typed" "$(cat "$_caretaker_work/ids")"
}

# the program of that name that comes after the guard's own folders
find_next() {
  IFS=:
  for _caretaker_folder in $PATH; do
    case $_caretaker_folder in '' | "$_caretaker_here"/*) continue ;; esac
    [ -x "$_caretaker_folder/$1" ] && ! [ "$_caretaker_folder/$1" -ef "$_caretaker_here/bin/$1" ] && ! [ "$_caretaker_folder/$1" -ef "$_caretaker_here/only/$1/$1" ] && { printf '%s\n' "$_caretaker_folder/$1"; unset IFS; return 0; }
  done
  unset IFS
  return 1
}

# ---- windows: docs/guards.md, part 5 ----

window() { refuse 'a password window' "nothing was run. $1"; }

# Whether a keychain is open, asked in the one way that opens no window. Without an answer it counts as closed.
open_keychain() {
  start_work || return 1
  within "$_caretaker_work/open" "$(PATH=$_caretaker_given; find_next osascript || echo osascript)" -l JavaScript -e 'ObjC.import("Security")
function run(a) { var k = Ref(), s = Ref(); if ($.SecKeychainOpen(a[0], k) !== 0) return "closed"; return $.SecKeychainGetStatus(k[0], s) === 0 && (s[0] & 1) ? "open" : "closed" }' "$1" || return 1
  grep -qx open "$_caretaker_work/open"
}

_caretaker_own_keychain='Use a keychain of your own, named at the end of each call: k="$(mktemp -d)/test.keychain-db"; security create-keychain -p test "$k"; security unlock-keychain -p test "$k"; and security delete-keychain "$k" at the end.'

# has <word> <words>: whether one of them is that word
has() {
  _caretaker_wanted=$1
  shift
  for _caretaker_word in "$@"; do [ "$_caretaker_word" != "$_caretaker_wanted" ] || return 0; done
  return 1
}

judge_security() {
  while [ $# -gt 0 ]; do
    case $1 in
      -q | -v | -l) shift ;;
      -i | -p) window "What is typed into \`security $1\` cannot be looked at. Give each command as its own call." ;;
      *) break ;;
    esac
  done
  _caretaker_verb=${1:-help}
  [ $# -gt 0 ] && shift
  case $_caretaker_verb in
    help | error | leaks | list-smartcards | find-certificate | find-identity | verify-cert | dump-trust-settings | requirement-evaluate | translocate-*) return 0 ;;
    list-keychains | default-keychain | login-keychain)
      ! has -s "$@" || window "\`security $_caretaker_verb -s\` changes the keychains of all programs. Name your own keychain at the end of each call; anything else your person runs, in a terminal on $(computer)."
      return 0 ;;
    find-generic-password | find-internet-password)
      _caretaker_secret=0
      for _caretaker_word in "$@"; do case $_caretaker_word in -g* | -w* | -h*[gw]*) _caretaker_secret=1 ;; esac; done
      [ $_caretaker_secret = 1 ] || return 0 ;;
    dump-keychain) has -d "$@" || return 0 ;;
    create-keychain | unlock-keychain | lock-keychain | delete-keychain | set-keychain-settings | show-keychain-info | set-keychain-password | add-generic-password | add-internet-password | delete-generic-password | delete-internet-password | set-generic-password-partition-list | set-internet-password-partition-list | set-key-partition-list | find-key | create-keypair | add-certificates | delete-certificate | delete-identity | import | export) ;;
    *) window "\`security $_caretaker_verb\` asks for a password, or is not known to the guard. If it is needed, your person runs it, in a terminal on $(computer)." ;;
  esac
  # the keychain is what -k names for these, else the last word
  _caretaker_keychain=
  case $_caretaker_verb in
    import | export | add-certificates | create-keypair)
      _caretaker_before=
      for _caretaker_word in "$@"; do [ "$_caretaker_before" != -k ] || _caretaker_keychain=$_caretaker_word; _caretaker_before=$_caretaker_word; done ;;
    *) for _caretaker_word in "$@"; do _caretaker_keychain=$_caretaker_word; done ;;
  esac
  _caretaker_folder=
  case $_caretaker_keychain in */*) _caretaker_folder=$(real "${_caretaker_keychain%/*}") || _caretaker_folder= ;; esac
  case $_caretaker_folder/ in / | */Library/Keychains/*)
    window "\`security $_caretaker_verb\` would open a password window, or use a keychain of the person. $_caretaker_own_keychain" ;;
  esac
  if [ "$_caretaker_verb" = create-keychain ]; then has -p "$@" || window "Without -p <password> \`security create-keychain\` asks for one. $_caretaker_own_keychain"; return 0; fi
  [ "$(head -c 4 "$_caretaker_keychain" 2>/dev/null)" = kych ] || window "$_caretaker_keychain is no keychain. $_caretaker_own_keychain"
  # without -P these ask in a window when what they carry is under a passphrase: manual of macOS, `security import` and `export`
  case $_caretaker_verb in
    import)
      for _caretaker_word in "$@"; do
        case $_caretaker_word in -w | pkcs12 | pkcs8 | *.[Pp]12 | *.[Pp][Ff][Xx] | *.[Pp]8) passphrase "$@"; break ;; esac
      done ;;
    export)
      _caretaker_type=all _caretaker_secret=0 _caretaker_before=
      for _caretaker_word in "$@"; do
        [ "$_caretaker_before" != -t ] || _caretaker_type=$_caretaker_word
        case $_caretaker_word in -w | pkcs12 | pkcs8) _caretaker_secret=1 ;; esac
        _caretaker_before=$_caretaker_word
      done
      case $_caretaker_type:$_caretaker_secret in certs:0 | pubKeys:0) ;; *) passphrase "$@" ;; esac ;;
  esac
  case $_caretaker_verb in
    unlock-keychain) has -p "$@" || window "Without -p <password> \`security unlock-keychain\` asks for one."; return 0 ;;
    delete-keychain | lock-keychain) return 0 ;;
    set-keychain-password) has -o "$@" && has -p "$@" || window "Without -o and -p \`security set-keychain-password\` asks for them." ;;
    set-*-partition-list) has -k "$@" || window "Without -k <the keychain's password> \`security $_caretaker_verb\` asks for it." ;;
    add-*-password)
      if has -U "$@" && { has -A "$@" || has -T "$@"; }; then window "Changing who may read an entry that is there opens a window. Delete the entry, then add it again without -U."; fi
      if has -T "$@" && ! has /usr/bin/security "$@"; then window "With -T name also -T /usr/bin/security, or reading it back opens a window."; fi ;;
  esac
  open_keychain "$_caretaker_keychain" || window "The keychain $_caretaker_keychain is locked. First: security unlock-keychain -p <its password> \"$_caretaker_keychain\""
}

passphrase() {
  for _caretaker_word in "$@"; do case $_caretaker_word in -P*) return 0 ;; esac; done
  window "Without -P <passphrase> \`security $_caretaker_verb\` asks for one."
}

debugger() {
  start_work || window "There is no room to ask whether developer mode is on."
  within "$_caretaker_work/mode" "$(PATH=$_caretaker_given; find_next DevToolsSecurity || echo DevToolsSecurity)" -status && grep -q 'is currently enabled' "$_caretaker_work/mode" && return 0
  window "\`$1\` would open a password window: developer mode is off. Print and log instead, or your person switches it on once, in a terminal on $(computer): sudo DevToolsSecurity -enable"
}

judge_windows() {
  case $_caretaker_command in
    security) judge_security "$@" ;;
    lldb) debugger lldb ;;
    xcrun)
      case " $* " in
        *' lldb '* | *' debugserver '*) debugger "xcrun $1" ;;
        *' xctrace record '*) debugger 'xcrun xctrace record' ;;
      esac ;;
    xctrace) [ "${1:-}" != record ] || debugger 'xctrace record' ;;
    swift) [ "${1:-repl}" != repl ] || debugger 'swift repl' ;;
    osascript)
      case " $* " in *'administrator privileges'*) window "With administrator privileges osascript opens a password window. Your person runs it, in a terminal on $(computer)." ;; esac ;;
  esac
}

# ---- machines: docs/guards.md, part 10. What cannot be told goes on. ----

# Before a refusal, the program that has no socket yet, as while it starts. Without a list nobody can tell.
host_is_off() {
  _caretaker_host_off && start_work && within "$_caretaker_work/hosts" ps -A -ww -o args= && [ -s "$_caretaker_work/hosts" ] || return 1
  ! _caretaker_host_listed "$_caretaker_work/hosts"
}

# Sets `text` to what stands in a file, without starting a program.
read_text() {
  _caretaker_text=
  [ -r "$1" ] && [ -f "$1" ] || return 1
  while IFS= read -r _caretaker_line || [ -n "$_caretaker_line" ]; do _caretaker_text=$_caretaker_text$_caretaker_line$_caretaker_nl; done <"$1"
}

orb_starts() {
  case ${1:-} in status | version | help | completion | --help | -h | --version) return 1 ;; esac
  [ "$*" != stop ] || return 1
  # behind any other word --help is for a program inside the machine
  case ${2:-}:${1:-} in --help:clone | --help:config | --help:create | --help:default | --help:delete | --help:export | --help:import | --help:info | --help:list | --help:login | --help:logout | --help:logs | --help:pull | --help:push | --help:rename | --help:reset | --help:restart | --help:run | --help:start | --help:stop | --help:update) return 1 ;; esac
}

open_starts() {
  while [ $# -gt 0 ]; do
    case $1 in
      --args) return 1 ;;
      --env | --arch | --stdin | --stdout | --stderr) shift ;;
      --*) ;;
      -?*)
        _caretaker_rest=${1#-}
        while [ -n "$_caretaker_rest" ]; do
          _caretaker_letter=${_caretaker_rest%"${_caretaker_rest#?}"} _caretaker_rest=${_caretaker_rest#?}
          case $_caretaker_letter in
            R | h) return 1 ;;
            a | b | s | i | o)
              [ -n "$_caretaker_rest" ] || { shift; _caretaker_rest=${1:-}; }
              case $_caretaker_letter in a | b) opened $_caretaker_letter "$_caretaker_rest"; return ;; esac
              break ;;
          esac
        done ;;
      *) ! opened path "$1" || return 0 ;;
    esac
    [ $# = 0 ] || shift
  done
  return 1
}

# Names of applications are the same in small letters and large.
small() { printf '%s' "$1" | tr '[:upper:]' '[:lower:]'; }
opened() {
  _caretaker_word=$(small "${2%/}")
  case $1 in
    a) case /${_caretaker_word%.app}.app in *"$(small "$_caretaker_host_app")") return 0 ;; esac ;;
    b) [ "$_caretaker_word" != "$(small "$_caretaker_host_id")" ] || return 0 ;;
    path) case $_caretaker_word in *"$(small "$_caretaker_host_app")" | "$_caretaker_host_scheme"*) return 0 ;; esac ;;
  esac
  return 1
}

# ssh_leads <words of ssh>. `-G` connects to nothing, but runs each `Match exec` that counts for the host, by the shell
# that SHELL names. With one that does not exist ssh runs none and fails: then `false` stands for it, so each condition is
# a no and still nothing of the person runs. A script named ssh could do anything.
ssh_leads() {
  _caretaker_ssh=$(PATH=$_caretaker_given; find_next ssh) || return 1
  [ "$(head -c 2 "$_caretaker_ssh" 2>/dev/null)" != '#!' ] || _caretaker_ssh=/usr/bin/ssh
  _caretaker_said=$(SHELL=/nonexistent "$_caretaker_ssh" -o CanonicalizeHostname=no -G "$@" </dev/null 2>/dev/null) ||
    _caretaker_said=$(SHELL=/usr/bin/false "$_caretaker_ssh" -o CanonicalizeHostname=no -G "$@" </dev/null 2>/dev/null) || return 1
  _caretaker_said=$_caretaker_nl$_caretaker_said$_caretaker_nl
  case $_caretaker_said in
    *"${_caretaker_nl}proxycommand none$_caretaker_nl"*) ;;
    *"${_caretaker_nl}proxycommand "*)
      _caretaker_word=${_caretaker_said#*"${_caretaker_nl}proxycommand "}
      case ${_caretaker_word%%"$_caretaker_nl"*} in *"$_caretaker_host_app/"*) return 0 ;; esac
      return 1 ;;
  esac
  # behind a jump this address is another computer's
  case $_caretaker_said in *"${_caretaker_nl}proxyjump none$_caretaker_nl"*) ;; *"${_caretaker_nl}proxyjump "*) return 1 ;; esac
  case $_caretaker_said in *"${_caretaker_nl}port $_caretaker_host_port$_caretaker_nl"*) ;; *) return 1 ;; esac
  case $_caretaker_said in *"${_caretaker_nl}hostname 127.0.0.1$_caretaker_nl"* | *"${_caretaker_nl}hostname localhost$_caretaker_nl"* | *"${_caretaker_nl}hostname ::1$_caretaker_nl"*) return 0 ;; esac
  return 1
}

# The words up to the host and its options are asked about; the command for the other computer may be a whole script.
ssh_starts() {
  _caretaker_named= _caretaker_value= _caretaker_given_words=$#
  for _caretaker_word in "$@"; do
    if [ -n "$_caretaker_value" ]; then
      _caretaker_value=
    elif [ "$_caretaker_named" = next ]; then
      _caretaker_named=1
    else
      case $_caretaker_word in
        --) [ -z "$_caretaker_named" ] || break; _caretaker_named=next ;;
        -?*)
          _caretaker_rest=${_caretaker_word#-}
          while [ -n "$_caretaker_rest" ]; do
            _caretaker_letter=${_caretaker_rest%"${_caretaker_rest#?}"} _caretaker_rest=${_caretaker_rest#?}
            case $_caretaker_letter in
              # these connect to nothing new
              G | V | Q | O) return 1 ;;
              [BbcDEeFIiJLlmopPRSWw]) [ -n "$_caretaker_rest" ] || _caretaker_value=1; break ;;
            esac
          done ;;
        *) [ -z "$_caretaker_named" ] || break; _caretaker_named=1 ;;
      esac
    fi
    set -- "$@" "$_caretaker_word"
  done
  shift $_caretaker_given_words
  ssh_leads "$@"
}

# Each different place that scp or sftp names on another computer, with the options that say how ssh gets there. After 8
# the rest goes on unasked: each costs the start of an ssh.
copy_starts() {
  _caretaker_options= _caretaker_places=
  while [ $# -gt 0 ]; do
    case $1 in
      --) ;;
      -?*)
        _caretaker_rest=${1#-}
        while [ -n "$_caretaker_rest" ]; do
          _caretaker_letter=${_caretaker_rest%"${_caretaker_rest#?}"} _caretaker_rest=${_caretaker_rest#?}
          case $_caretaker_command:$_caretaker_letter in
            *:[SD]) return 1 ;;
            *:[cFiJloPX] | sftp:[BbRs])
              [ -n "$_caretaker_rest" ] || { shift; _caretaker_rest=${1:-}; }
              case $_caretaker_letter in
                P) _caretaker_options="$_caretaker_options-p$_caretaker_nl$_caretaker_rest$_caretaker_nl" ;;
                F | J | o) _caretaker_options="$_caretaker_options-$_caretaker_letter$_caretaker_nl$_caretaker_rest$_caretaker_nl" ;;
              esac
              break ;;
          esac
        done ;;
      scp://* | sftp://*)
        _caretaker_word=${1#*://}
        _caretaker_places=${_caretaker_places}ssh://${_caretaker_word%%/*}$_caretaker_nl ;;
      '['*) ;;
      *:*) case ${1%%:*} in '' | */*) ;; *) _caretaker_places=$_caretaker_places${1%%:*}$_caretaker_nl ;; esac ;;
      *) [ $_caretaker_command = scp ] || _caretaker_places=$_caretaker_places$1$_caretaker_nl ;;
    esac
    [ $# = 0 ] || shift
    # sftp takes one place, and what follows is a folder here
    [ $_caretaker_command = scp ] || [ -z "$_caretaker_places" ] || break
  done
  _caretaker_asked_places=$_caretaker_nl _caretaker_count=0 _caretaker_leads=1
  set -f
  IFS=$_caretaker_nl
  for _caretaker_place in $_caretaker_places; do
    case $_caretaker_asked_places in *"$_caretaker_nl$_caretaker_place$_caretaker_nl"*) continue ;; esac
    [ $_caretaker_count -lt 8 ] || break
    _caretaker_count=$((_caretaker_count + 1)) _caretaker_asked_places=$_caretaker_asked_places$_caretaker_place$_caretaker_nl
    set -- $_caretaker_options -- "$_caretaker_place"
    unset IFS
    if ssh_leads "$@"; then _caretaker_leads=0; break; fi
    IFS=$_caretaker_nl
  done
  unset IFS
  set +f
  return $_caretaker_leads
}

# Whether an address of Docker is the socket of that program, itself or by a link such as /var/run/docker.sock.
socket_leads() {
  case $1 in unix://*) _caretaker_word=${1#unix://} ;; *) return 1 ;; esac
  case $_caretaker_word in *"$_caretaker_host_docker") return 0 ;; esac
  [ -L "$_caretaker_word" ] || return 1
  case $(readlink "$_caretaker_word") in *"$_caretaker_host_docker") return 0 ;; esac
  return 1
}

# docker_leads <host> <context> <folder of settings>, as typed: the order is Docker's own.
docker_leads() {
  _caretaker_config=${3:-${DOCKER_CONFIG:-${HOME:-}/.docker}} _caretaker_context=$2
  [ -z "$1" ] || { socket_leads "$1"; return; }
  if [ -z "$_caretaker_context" ]; then
    [ -z "${DOCKER_HOST:-}" ] || { socket_leads "$DOCKER_HOST"; return; }
    _caretaker_context=${DOCKER_CONTEXT:-}
  fi
  if [ -z "$_caretaker_context" ] && read_text "$_caretaker_config/config.json"; then
    case $_caretaker_text in
      *'"currentContext"'*:*'"'*) _caretaker_context=${_caretaker_text#*'"currentContext"'*:*'"'} _caretaker_context=${_caretaker_context%%'"'*} ;;
    esac
  fi
  case $_caretaker_context in '' | default) socket_leads unix:///var/run/docker.sock; return ;; esac
  for _caretaker_file in "$_caretaker_config"/contexts/meta/*/meta.json; do
    read_text "$_caretaker_file" || continue
    case $_caretaker_text in
      *"\"Name\":\"$_caretaker_context\""*'"docker":{"Host":"'*)
        _caretaker_word=${_caretaker_text#*'"docker":{"Host":"'}
        socket_leads "${_caretaker_word%%'"'*}"
        return ;;
    esac
  done
  return 1
}

# Whether a build goes to the engine itself: `docker build` leaves it only for a builder that is named, `docker buildx`
# also for one that was chosen with `buildx use`.
build_asks() { # <"chosen" when that counts> <words>
  _caretaker_chosen=$1
  shift
  case ${BUILDX_BUILDER:-default} in default) ;; *) return 1 ;; esac
  for _caretaker_word in "$@"; do case $_caretaker_word in --builder | --builder=* | --print | --help) return 1 ;; esac; done
  [ -n "$_caretaker_chosen" ] || return 0
  read_text "${BUILDX_CONFIG:-${_caretaker_at_config:-${DOCKER_CONFIG:-${HOME:-}/.docker}}/buildx}/current" || return 0
  case $_caretaker_text in *'"Name":""'* | *'"Name":"default"'*) return 0 ;; esac
  return 1
}

# Only verbs that always ask the engine. One word more is looked at for `--help`, which asks nobody.
docker_starts() {
  _caretaker_at_host= _caretaker_at_context= _caretaker_at_config= _caretaker_compose=
  [ $_caretaker_command = docker ] || _caretaker_compose=1
  while [ $# -gt 0 ]; do
    case $_caretaker_compose:$1 in
      :-H | :--host) shift; _caretaker_at_host=${1:-} ;;
      :-c | :--context) shift; _caretaker_at_context=${1:-} ;;
      :--config) shift; _caretaker_at_config=${1:-} ;;
      :--host=*) _caretaker_at_host=${1#*=} ;;
      :--context=*) _caretaker_at_context=${1#*=} ;;
      :--config=*) _caretaker_at_config=${1#*=} ;;
      :-l | :--log-level | :--tlscacert | :--tlscert | :--tlskey) shift ;;
      1:-f | 1:--file | 1:-p | 1:--project-name | 1:--project-directory | 1:--env-file | 1:--profile | 1:--ansi | 1:--progress | 1:--parallel) shift ;;
      *:-h | *:--help | *:-v | *:--version) return 1 ;;
      :-H?*) _caretaker_at_host=${1#-H} _caretaker_at_host=${_caretaker_at_host#=} ;;
      :-c?*) _caretaker_at_context=${1#-c} _caretaker_at_context=${_caretaker_at_context#=} ;;
      :compose) _caretaker_compose=1 ;;
      *:-*) ;;
      *) break ;;
    esac
    [ $# = 0 ] || shift
  done
  [ "${2:-}" != --help ] || return 1
  case $_caretaker_compose:${1:-} in
    :attach | :commit | :cp | :create | :diff | :events | :exec | :export | :history | :images | :import | :info | :inspect | :kill | :load | :logs | :pause | :port | :ps | :pull | :push | :rename | :restart | :rm | :rmi | :run | :save | :search | :start | :stats | :stop | :tag | :top | :unpause | :update | :version | :wait) ;;
    :build) build_asks '' "$@" || return 1 ;;
    :buildx | :builder)
      _caretaker_verb=
      for _caretaker_word in "$@"; do case $_caretaker_word in buildx | builder | -D | --debug) ;; *) _caretaker_verb=$_caretaker_word; break ;; esac; done
      case $_caretaker_verb in bake | build | du | prune) ;; *) return 1 ;; esac
      build_asks chosen "$@" || return 1 ;;
    :stack) case ${2:-}:${3:-} in : | config:* | *:--help) return 1 ;; esac ;;
    :config | :container | :image | :network | :node | :plugin | :secret | :service | :swarm | :system | :volume) [ -n "${2:-}" ] && [ "${3:-}" != --help ] || return 1 ;;
    1:attach | 1:build | 1:commit | 1:cp | 1:create | 1:down | 1:events | 1:exec | 1:images | 1:kill | 1:logs | 1:ls | 1:pause | 1:port | 1:ps | 1:pull | 1:push | 1:restart | 1:rm | 1:run | 1:start | 1:stats | 1:stop | 1:top | 1:unpause | 1:up | 1:volumes | 1:wait | 1:watch) ;;
    *) return 1 ;;
  esac
  docker_leads "$_caretaker_at_host" "$_caretaker_at_context" "$_caretaker_at_config"
}

judge_machines() {
  . "$_caretaker_here/machines.sh" || exit 2
  case $_caretaker_command in
    orb | orbctl) orb_starts "$@" || return 0 ;;
    open) open_starts "$@" || return 0 ;;
    ssh) ssh_starts "$@" || return 0 ;;
    scp | sftp) copy_starts "$@" || return 0 ;;
    docker | docker-compose) docker_starts "$@" || return 0 ;;
    *) return 0 ;;
  esac
  host_is_off || return 0
  refuse "$_caretaker_host is off" "nothing was run, because $_caretaker_host is off and \`$_caretaker_command\` would reach for it and could start it; go on without it and leave it off, it comes back when your person opens it."
}

[ -z "$_caretaker_once" ] || . "$_caretaker_here/found.sh" || exit 2
case $_caretaker_about in
  machines) judge_machines "$@" ;;
  kill) do_kill "$@" ;;
  pkill) do_pkill "$@" ;;
  killall) do_killall "$@" ;;
  docker) do_docker "$@" ;;
  docker-compose) do_compose "$@" ;;
  rm | mv) judge_folders "$@" ;;
  security | lldb | xcrun | xctrace | swift | osascript) judge_windows "$@" ;;
esac
exit 0
