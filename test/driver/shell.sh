#!/bin/sh
# shell.sh <shell> <folder> <command>: runs the command in that shell, from that folder, in a session of its own, as an agent's
# command runs: `kill 0` in it reaches nothing of the tests.
cd "$2" && exec perl -e 'use POSIX; POSIX::setsid(); exec @ARGV' "$1" -c "$3"
