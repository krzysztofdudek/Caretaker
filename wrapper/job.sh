#!/bin/sh
# job.sh run [--first] [--away <code>] <job> <every> -- <command>  |  job.sh report <job> <every> ok|failed|away ["note"]
# One line when a job begins and one when it ended, in data/jobs/runs-<month>.tsv (docs/tidying-and-jobs.md, part 6):
#   time, job, every, began|ok|failed|put off, code, seconds, number of this shell, its start, start of the computer, last line
# `put off`: what the job needs is away, so the run is neither good nor failed.
# The job comes first: nothing that fails here may keep the command from running or change its code. So no `set -e`, and no
# redirection on `:` or `exec` that may fail, which would end the shell.

usage() {
  echo 'usage: caretaker run [--first] [--away <code>] <job> <every> -- <command>' >&2
  echo '       caretaker report <job> <every> ok|failed|away ["note"]' >&2
  exit 2
}
named() {
  case $1 in '' | *[!A-Za-z0-9-]*) return 1 ;; esac
  [ "${#1}" -le 60 ] || return 1
  case $2 in -) return 0 ;; *[mhd]) ;; *) return 1 ;; esac
  case ${2%?} in '' | *[!0-9]*) return 1 ;; esac
}

jobs=${HOME:-}/.oma/caretaker/data/jobs
# a system unit of systemd has no HOME: the installed wrapper then writes beside itself, but only into a folder of the
# one who runs it, since a file that root left there could not be read
if [ -z "${HOME:-}" ]; then
  case $0 in */.oma/caretaker/job.sh) [ -O "${0%/job.sh}" ] && jobs=${0%/job.sh}/data/jobs ;; esac
fi
tab=$(printf '\t')

begin_of() { # the number of a program: when it started, as the system counts it
  if [ -r "/proc/$1/stat" ]; then
    sed 's/^.*) //' "/proc/$1/stat" 2>/dev/null | cut -d' ' -f20
  else
    at=$(LC_ALL=C ps -o lstart= -p "$1" 2>/dev/null) && LC_ALL=C date -j -f '%a %b %d %T %Y' "$at" +%s 2>/dev/null
  fi
}
boot() { cat /proc/sys/kernel/random/boot_id 2>/dev/null || sysctl -n kern.bootsessionuuid 2>/dev/null; }
now() { date +%s 2>/dev/null; }
line() { # result code seconds last
  (
    umask 077
    mkdir -p "$jobs" && printf '%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\t%s\n' \
      "$(now)" "$job" "$every" "$1" "$2" "$3" "$$" "$(begin_of $$)" "$(boot)" "$4" >>"$jobs/runs-$(date -u +%Y-%m).tsv"
  ) 2>/dev/null
}
# said in the kept output where a cutting stood while the job still wrote
mark='[caretaker: this output was shortened while the job ran; lines may be missing here]'
# The kept output to its last half; `tee` appends, so it goes on at the new end. A file cannot lose its beginning in one
# step, so what is written between the last copying and the emptying is lost: nothing that starts a program stands there.
# The end of an ended job does not depend on this: see `kept` below.
cut_down() {
  [ -f "$out" ] && size=$(wc -c <"$out") && [ "$size" -gt "$keep" ] || return
  from=$((size - keep / 2 + 1))
  tail -c "+$from" "$out" >"$out.cut" && copied=$(wc -c <"$out.cut") &&
    tail -c "+$((from + copied))" "$out" >>"$out.cut" && true >"$out" && {
    cat "$out.cut"
    [ -z "$(tail -c 1 "$out.cut")" ] || echo
    echo "$mark"
  } >>"$out"
  rm -f "$out.cut"
} 2>/dev/null
# a cutting that was broken off after the emptying: what it had copied goes back
mend() {
  [ -s "$out.cut" ] && [ "$(wc -c <"$out")" -lt "$(wc -c <"$out.cut")" ] && { cat "$out.cut"; echo; echo "$mark"; } >>"$out"
  rm -f "$out.cut"
} 2>/dev/null
plain() { LC_ALL=C tr '\000-\037' ' ' | LC_ALL=C cut -c1-300; }

case ${1:-} in
  report)
    [ $# -ge 4 ] && [ $# -le 5 ] || usage
    job=$2 every=$3
    named "$job" "$every" || usage
    case $4 in ok | failed) result=$4 ;; away) result='put off' ;; *) usage ;; esac
    line "$result" '' '' "$(printf '%s' "${5:-}" | plain)"
    exit ;;
  run) shift ;;
  *) usage ;;
esac

first= away=
while :; do
  case ${1:-} in
    --first) first=yes; shift ;;
    --away) [ $# -ge 2 ] || usage; away=$2; shift 2 ;;
    *) break ;;
  esac
done
[ $# -ge 4 ] && [ "$3" = -- ] || usage
job=$1 every=$2
shift 3
PATH=${PATH:+$PATH:}${HOME:-}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin
export PATH

# 126 and 127 say that the program is not there, which is never a thing being away
case $away in
  '') ;;
  [1-9] | [1-9][0-9] | 1[0-9][0-9] | 2[0-4][0-9] | 25[0-5]) case $away in 126 | 127) away=none ;; esac ;;
  *) away=none ;;
esac
if [ "$away" = none ]; then
  [ -n "$first" ] && usage
  echo "caretaker: --away takes a code from 1 to 255, but not 126 or 127, so no code of this run means away" >&2
  away=
fi

logged=yes
if ! named "$job" "$every"; then
  [ -n "$first" ] && usage
  echo "caretaker: '$job' '$every' is no name and interval of a job, so this run is not in the log" >&2
  logged=
fi

if [ -n "$first" ]; then
  # what stands before a script is only its shell; the script is what may be missing
  there=$1
  case ${1##*/} in sh | bash | zsh) case ${2:--} in -*) ;; *) there=$2 ;; esac ;; esac
  command -v "$there" >/dev/null 2>&1 || [ -f "$there" ] || { echo "caretaker: $job cannot run, its program is missing: $there" >&2; exit 1; }
  awk -F "$tab" -v job="$job" '$2 == job && ($4 == "ok" || $4 == "failed") && $5 != 126 && $5 != 127 { found = 1 } END { exit !found }' \
    "$jobs"/runs-*.tsv 2>/dev/null && exit 0
fi

# A background command of a script ignores Ctrl-C and Ctrl-\, and neither dash nor the bash of a Mac can take that back.
# GNU env can; a Mac has no such env, and has perl.
back='$SIG{INT} = $SIG{QUIT} = "DEFAULT"; exec { $ARGV[0] } @ARGV; print STDERR "$ARGV[0]: $!\n"; exit($!{ENOENT} ? 127 : 126)'
reset=none
case $1 in *=*) ;; *) env --default-signal=INT,QUIT true 2>/dev/null && reset=env ;; esac
[ "$reset" = none ] && command -v perl >/dev/null 2>&1 && reset=perl

# What it prints passes through two named pipes to `tee`, which keeps a copy in the file and hands another to a `tail`.
# That one holds the last part in memory, and it replaces the file once everything is through: the end of the output is
# then whole, whatever a cutting of the file lost meanwhile.
pipes= out= tees= watch=
keep=${CARETAKER_KEEP:-5242880}
if [ -n "$logged" ] && (true 9>&2) && (true 9>&1) 2>/dev/null &&
  out=$jobs/output/$job.log && (umask 077 && mkdir -p "$jobs/output" && true >"$out") 2>/dev/null &&
  pipes=$(mktemp -d 2>/dev/null) && mkfifo "$pipes/out" "$pipes/err" "$pipes/end" 2>/dev/null; then
  exec 6>&1 7>&2
  # each leaves a mark when everything is through: waiting for them must be able to give up
  # a stop reaches the whole group: `tee` stays until the command has said its last words
  (trap '' TERM INT HUP QUIT USR1 USR2; tail -c "$keep" >"$pipes/kept" 2>/dev/null <"$pipes/end" 6>&- 7>&- && true 2>/dev/null >"$pipes/kept.whole"; true 2>/dev/null >"$pipes/end.done") &
  # each `tee` opens the pipe of the end before the command can open its own, so the `tail` sees no end too early
  (trap '' TERM INT HUP QUIT USR1 USR2; tee -a "$out" "$pipes/end" 3>"$pipes/end" <"$pipes/out" >&6 2>/dev/null 6>&- 7>&-; true 2>/dev/null >"$pipes/out.done") &
  tees='out end'
  # one pipe for both when they go to one place, so that their order stays
  if [ /dev/fd/6 -ef /dev/fd/7 ]; then
    both=yes
  else
    both=
    (trap '' TERM INT HUP QUIT USR1 USR2; tee -a "$out" "$pipes/end" 3>"$pipes/end" <"$pipes/err" >&7 2>/dev/null 6>&- 7>&-; true 2>/dev/null >"$pipes/err.done") &
    tees='out err end'
  fi
  (
    # a stop of the whole group must not break a cutting off halfway: the wrapper ends this one, by KILL
    trap '' TERM INT HUP QUIT USR1 USR2
    while [ -d "$pipes" ] && kill -0 $$ 2>/dev/null; do
      sleep "${CARETAKER_EVERY:-5}" &
      echo $! >"$pipes/nap"
      wait $!
      if mkdir "$pipes/trim" 2>/dev/null; then
        cut_down
        rmdir "$pipes/trim"
      fi
    done
  ) </dev/null >/dev/null 2>&1 6>&- 7>&- &
  watch=$!
fi

got= signal= child=
pass() {
  got=yes signal=$1
  # Ctrl-C at a terminal reaches the command by itself, and twice means something else to many programs
  case $1 in INT | QUIT) [ -t 0 ] && return ;; esac
  [ -n "$child" ] && kill -s "$1" "$child" 2>/dev/null
}
for one in TERM INT HUP QUIT USR1 USR2; do trap "pass $one" "$one"; done

[ -n "$logged" ] && line began '' '' ''
began=$(now)
input=
(true 9<&0) 2>/dev/null && exec 5<&0 && input=yes
(
  trap - INT QUIT
  [ -n "$input" ] && exec <&5 5<&-
  if [ -n "$tees" ]; then
    exec >"$pipes/out"
    if [ -n "$both" ]; then exec 2>&1; else exec 2>"$pipes/err"; fi
    exec 6>&- 7>&-
  fi
  case $reset in
    env) exec env --default-signal=INT,QUIT -- "$@" ;;
    perl) exec perl -e "$back" -- "$@" ;;
    *) exec "$@" ;;
  esac
) &
child=$!
while :; do
  got=
  wait "$child"
  code=$?
  [ -n "$got" ] || break
done
ended=$(now)
# something the command left behind may hold its output open for good: it is not waited for
tries=$((${CARETAKER_DRAIN:-5} * 20))
for one in $tees; do
  while [ ! -e "$pipes/$one.done" ] && [ "$tries" -gt 0 ]; do
    tries=$((tries - 1))
    "${CARETAKER_NAP:-sleep}" 0.05
  done
done
# the `tail` has all only when nothing that outlives the command still holds its output
whole=
[ -n "$tees" ] && [ -e "$pipes/end.done" ] && [ -e "$pipes/kept.whole" ] && whole=yes
# The cutter is over before the file is touched again. Where the file stays, its cutting is let finish first, by the
# lock it holds meanwhile; one that died halfway has left the lock, so that is not waited for without end.
if [ -n "$watch" ]; then
  if [ -z "$whole" ]; then
    tries=100
    while ! mkdir "$pipes/trim" 2>/dev/null && [ "$tries" -gt 0 ]; do
      tries=$((tries - 1))
      "${CARETAKER_NAP:-sleep}" 0.05
    done
  fi
  kill -KILL "$watch" 2>/dev/null
  wait "$watch" 2>/dev/null
  kill -KILL "$(cat "$pipes/nap" 2>/dev/null)" 2>/dev/null
fi
# A new file takes the old one's place, so a program that the cutter left writing reaches only the old one. The second
# `tail` is there because one that reads a pipe may give more than it was asked for.
if [ -n "$whole" ]; then
  (umask 077 && tail -c "$keep" "$pipes/kept" >"$out.new") 2>/dev/null && mv -f "$out.new" "$out" 2>/dev/null
  rm -f "$out.new" "$out.cut"
elif [ -n "$watch" ]; then
  mend
  cut_down
fi
[ -n "$pipes" ] && rm -rf "$pipes"

if [ -n "$logged" ]; then
  result=ok
  [ "$code" = 0 ] || result=failed
  # one that a stop ended says nothing of what it needs
  # a signal that ends no run is the command's own business
  case $signal in
    TERM | INT | HUP | QUIT) ;;
    *) [ -n "$away" ] && [ "$code" = "$away" ] && result='put off' ;;
  esac
  last=
  [ -f "$out" ] && last=$(grep -a -v '^[[:space:]]*$' "$out" 2>/dev/null | grep -a -v -x -F "$mark" | tail -n 1)
  last=$(printf '%s' "$last" | plain)
  line "$result" "$code" "$((${ended:-0} - ${began:-0}))" "$last"
fi

if [ -n "$first" ]; then
  case $code in 126 | 127) echo "caretaker: $job cannot run" >&2; exit 1 ;; esac
  exit 0
fi
# ended by the signal that was passed on: end by it too, so that who started the job sees the same
if [ -n "$signal" ] && [ "$code" -gt 128 ] && [ "$(kill -l "$code" 2>/dev/null)" = "$signal" ]; then
  trap - "$signal"
  kill -s "$signal" $$
fi
exit "$code"
