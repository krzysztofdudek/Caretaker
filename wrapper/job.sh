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
cut_down() { # the kept output to its last part; `tee` appends, so it goes on at the new end
  [ -f "$out" ] && [ "$(wc -c <"$out")" -gt "$keep" ] && tail -c "$keep" "$out" >"$out.cut" && true >"$out" && cat "$out.cut" >>"$out"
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

# what it prints passes through two named pipes to `tee`, which keeps a copy
pipes= out= tees= watch=
keep=${CARETAKER_KEEP:-5242880}
if [ -n "$logged" ] && (true 9>&2) && (true 9>&1) 2>/dev/null &&
  out=$jobs/output/$job.log && (umask 077 && mkdir -p "$jobs/output" && true >"$out") 2>/dev/null &&
  pipes=$(mktemp -d 2>/dev/null) && mkfifo "$pipes/out" "$pipes/err" 2>/dev/null; then
  exec 6>&1 7>&2
  # each leaves a mark when everything is through: waiting for them must be able to give up
  # a stop reaches the whole group: `tee` stays until the command has said its last words
  (trap '' TERM INT HUP QUIT USR1 USR2; tee -a "$out" <"$pipes/out" >&6 2>/dev/null 6>&- 7>&-; true 2>/dev/null >"$pipes/out.done") &
  tees=out
  # one pipe for both when they go to one place, so that their order stays
  if [ /dev/fd/6 -ef /dev/fd/7 ]; then
    both=yes
  else
    both=
    (trap '' TERM INT HUP QUIT USR1 USR2; tee -a "$out" <"$pipes/err" >&7 2>/dev/null 6>&- 7>&-; true 2>/dev/null >"$pipes/err.done") &
    tees='out err'
  fi
  (
    # KILL, since a `sleep` that is only just forked would lose any other
    trap 'kill -KILL $! 2>/dev/null; exit 0' TERM
    # not waited for, and it goes by itself once the pipes are gone: a caller that ignores a stop leaves it deaf to one
    while [ -d "$pipes" ] && kill -0 $$ 2>/dev/null; do
      sleep "${CARETAKER_EVERY:-5}" &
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
# the last lines are on their way: from here on only this shell cuts, once they have all arrived
if [ -n "$watch" ]; then
  tries=100
  while ! mkdir "$pipes/trim" 2>/dev/null && [ "$tries" -gt 0 ]; do
    tries=$((tries - 1))
    sleep 0.05
  done
fi

# something the command left behind may hold its output open for good: it is not waited for
tries=$((${CARETAKER_DRAIN:-5} * 20))
for one in $tees; do
  while [ ! -e "$pipes/$one.done" ] && [ "$tries" -gt 0 ]; do
    tries=$((tries - 1))
    "${CARETAKER_NAP:-sleep}" 0.05
  done
done
[ -n "$pipes" ] && rm -rf "$pipes"
if [ -n "$watch" ]; then
  kill "$watch" 2>/dev/null
  cut_down
fi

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
  [ -f "$out" ] && last=$(grep -a -v '^[[:space:]]*$' "$out" 2>/dev/null | tail -n 1)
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
