#!/bin/sh
# Lets go what a list names, needing neither Caretaker nor the disk. A line is `program <number> <start>` or `group <path>`.
# The list goes once nothing of it stands any more. With a number of seconds, as on a Mac, where no unit waits for this
# script, it waits them out itself, or until TERM, and tries until all is let go.
list=$1

# the state and the start of a program, in the words of the system: /proc where there is one, else `ps`
look() {
  if [ -r /proc/self/stat ]; then
    read -r stat 2>/dev/null < "/proc/$1/stat" || return 1
    set -- ${stat##*) }
    state=$1
    start=${20}
  else
    found=$(LC_ALL=C TZ=UTC ps -o state= -o lstart= -p "$1") || return 1
    set -- $found
    state=$1
    shift
    start="$*"
  fi
}

let_go() {
  [ -r "$list" ] || return 0
  left=
  while read -r kind one two; do
    case $kind in
      program)
        # a number that now belongs to another program starts at another time, and is not touched
        look "$one" && [ "$start" = "$two" ] || continue
        kill -CONT "$one" 2>/dev/null
        look "$one" || continue
        case $state in T*|t*) left=1 ;; esac
        ;;
      group)
        [ -e "$one/cgroup.freeze" ] || continue
        echo 0 > "$one/cgroup.freeze" 2>/dev/null
        read -r state < "$one/cgroup.freeze" && [ "$state" = 0 ] || left=1
        ;;
    esac
  done < "$list"
  [ -n "$left" ] && return 1
  rm -f "$list"
}

if [ -n "$2" ]; then
  sleep "$2" &
  sleeper=$!
  trap 'kill "$sleeper" 2>/dev/null' TERM
  wait "$sleeper"
  trap '' TERM
  until let_go; do sleep 1; done
else
  let_go
fi
