#!/bin/sh
# once.sh guard ask -- <command>: prints the text that the person has to agree to.
# once.sh guard once <number> -- <command>: runs it once, when the page that the settings name says that they did.
# With --words-read behind the number: the agent read what the person wrote beside their yes.
# docs/guards.md, part 11. `caretaker guard ask` and `caretaker guard once` start it, without Node.
_caretaker_given=$PATH
_caretaker_guard=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd -P) || exit 1
_caretaker_data=${_caretaker_guard%/*}/data/guard
_caretaker_nl='
'
_caretaker_tab=$(printf '\t')
_caretaker_not=asked
_caretaker_read=
# how far it came: asking, answered, agreed, running
_caretaker_stage=
. "$_caretaker_guard/shown.sh" || exit 1

say() { printf 'Caretaker: %s\n' "$*" >&2; }
wrong() {
  say "nothing was $_caretaker_not. Type it so: caretaker guard ask -- <command>, or caretaker guard once <number> -- <command>, such as kill 48213${1:+. $1}"
  exit 2
}
whose() { printf '%s' "${LC_CARETAKER:-${CLAUDE_CODE_SESSION_ID:-${CODEX_THREAD_ID:-${COPILOT_AGENT_SESSION_ID:-${LEASE_RUN:+job:$LEASE_RUN}}}}}"; }
# <why, for the list> <sentence> [code]
no() {
  say "nothing was $_caretaker_not. $2"
  printf '%s\t%s\t%s\t%s\n' "$(date +%s)" "$(whose)" "${_caretaker_name:-guard}" "$1" 2>/dev/null >>"$_caretaker_data/refused"
  exit "${3:-1}"
}
computer() {
  _caretaker_computer_=
  [ ! -r "$_caretaker_data/name" ] || IFS= read -r _caretaker_computer_ <"$_caretaker_data/name"
  [ -n "$_caretaker_computer_" ] || { _caretaker_computer_=$(uname -n); _caretaker_computer_=${_caretaker_computer_%%.*}; }
  printf '%s' "$_caretaker_computer_"
}
# a word as a shell reads it back
quote() {
  case $1 in '' | *[!A-Za-z0-9_./:=@%+,-]*) ;; *) printf '%s' "$1"; return ;; esac
  _caretaker_rest=$1 _caretaker_quoted="'"
  while :; do
    case $_caretaker_rest in *\'*) _caretaker_quoted=$_caretaker_quoted${_caretaker_rest%%\'*}"'\\''"; _caretaker_rest=${_caretaker_rest#*\'} ;; *) break ;; esac
  done
  printf '%s' "$_caretaker_quoted$_caretaker_rest'"
}
number() { case $1 in '' | *[!0-9]*) return 1 ;; esac; }
unknown_word() { no 'a word that is not known' "$(printf '`%s` is not known here, so nobody could tell what it does. Name each program by its number, or each container by its name.' "$1")"; }

[ "${1:-}" = guard ] || wrong
_caretaker_how=${2:-}
_caretaker_number=
case $_caretaker_how in
  ask) [ "${3:-}" = -- ] || wrong; shift 3 ;;
  once)
    _caretaker_not=run
    _caretaker_number=${3:-}
    case $_caretaker_number in '' | [.-]* | *[!A-Za-z0-9._-]*) wrong "\"$(printf '%s' "$_caretaker_number" | tr -c 'A-Za-z0-9._-' '?')\" is no number of a question." ;; esac
    [ "${#_caretaker_number}" -le 40 ] || wrong 'That is no number of a question.'
    shift 3
    if [ "${1:-}" = --words-read ]; then _caretaker_read=1; shift; fi
    [ "${1:-}" = -- ] || wrong
    shift ;;
  *) wrong ;;
esac
[ $# -gt 0 ] || wrong

_caretaker_command=
for _caretaker_word in "$@"; do _caretaker_command="$_caretaker_command${_caretaker_command:+ }$(quote "$_caretaker_word")"; done
_caretaker_name=$1

[ -n "$(whose)" ] || { say "nothing was $_caretaker_not. This way is for agents. In a terminal of your own type the command itself."; exit 1; }
[ "${CARETAKER_GUARD:-}" != off ] && [ ! -e "$_caretaker_guard/off" ] && grep -qx programs "$_caretaker_data/rules" 2>/dev/null ||
  { say "nothing was $_caretaker_not. The guard holds nothing back here, so there is nothing to agree to."; exit 1; }

# ---- which words: strictly, for what the person reads has to be all that happens ----

case $_caretaker_name in
  kill | pkill | killall | docker) ;;
  *) no 'not a command for a yes' "A yes holds only for kill, pkill, killall and docker stop, kill and restart." ;;
esac
# `run` begins with the words before what is ended; _caretaker_signal is what docker is told
_caretaker_signal=
_caretaker_time=
_caretaker_run=
keep() { for _caretaker_word in "$@"; do _caretaker_run=$_caretaker_run$_caretaker_word$_caretaker_nl; done; }
# <command>: what holds what cannot be shown is not asked about
[ "$(shown "$_caretaker_command")" = "$_caretaker_command" ] || no 'a character that cannot be seen' 'The command holds a line break or a character that cannot be seen, so nobody could read it.'

read_kill() {
  shift
  case ${1:-}:${2:-} in -0:* | -s:0 | -n:0) no 'a signal that does not end' '0 is no signal that ends a program. A yes holds only for ending: HUP, INT, QUIT, ABRT, KILL or TERM.' ;; esac
  case ${1:-} in
    -s | -n) [ $# -gt 1 ] || wrong; shift 2 ;;
    -- | -[0-9]* | -[A-Za-z]*) case ${1:-} in --) ;; -1) [ $# -gt 1 ] || unknown_word -1; shift ;; *) shift ;; esac ;;
    -*) unknown_word "$1" ;;
  esac
  [ "${1:-}" != -- ] || shift
  [ $# -gt 0 ] || wrong
  for _caretaker_word in "$@"; do
    case $_caretaker_word in 0 | -0 | -1 | 1) unknown_word "$_caretaker_word" ;; esac
    number "${_caretaker_word#-}" || unknown_word "$_caretaker_word"
  done
}

read_docker() {
  shift
  while [ $# -gt 0 ]; do
    case $1 in
      -c | --context | -H | --host) [ $# -gt 1 ] || wrong; keep "$1" "$2"; shift 2 ;;
      --context=* | --host=*) keep "$1"; shift ;;
      -*) unknown_word "$1" ;;
      *) break ;;
    esac
  done
  [ "${1:-}" != container ] || shift
  _caretaker_verb=${1:-}
  case $_caretaker_verb in stop | kill | restart) shift ;; *) no 'not a command for a yes' "A yes holds only for kill, pkill, killall and docker stop, kill and restart." ;; esac
  keep "$_caretaker_verb"
  _caretaker_names=0
  while [ $# -gt 0 ]; do
    case $_caretaker_verb:$1 in
      *:-s | *:--signal) [ $# -gt 1 ] || wrong; _caretaker_signal=$2; keep "$1" "$2"; shift 2 ;;
      *:--signal=*) _caretaker_signal=${1#*=}; keep "$1"; shift ;;
      kill:-*) unknown_word "$1" ;;
      *:-t | *:--time | *:--timeout) number "${2:-}" || unknown_word "$1 ${2:-}"; _caretaker_time=$2; keep "$1" "$2"; shift 2 ;;
      *:--time=* | *:--timeout=*) number "${1#*=}" || unknown_word "$1"; _caretaker_time=${1#*=}; keep "$1"; shift ;;
      *) case $1 in '' | [!A-Za-z0-9]* | *[!A-Za-z0-9_.-]*) unknown_word "$1" ;; esac; _caretaker_names=$((_caretaker_names + 1)); shift ;;
    esac
  done
  [ $_caretaker_names -gt 0 ] || wrong
  # the guard's own word for a signal begins with a dash or `-s `
  if [ -n "$_caretaker_signal" ]; then _caretaker_signal="-s $_caretaker_signal"; elif [ "$_caretaker_verb" = kill ]; then _caretaker_signal=-KILL; fi
}

case $_caretaker_name in
  kill) read_kill "$@" ;;
  docker) read_docker "$@" ;;
esac

# ---- the page: its first line is since when, for the person alone ----

_caretaker_page=
[ ! -r "$_caretaker_data/once" ] || _caretaker_page=$(sed 1d "$_caretaker_data/once")
[ -n "$_caretaker_page" ] || no 'no page for a yes' "No page for a yes is set up on this computer. Give your person this command, for a terminal on $(computer): $_caretaker_command"
_caretaker_shown=${_caretaker_page%%"$_caretaker_nl"*}
[ -z "$_caretaker_read" ] || case $_caretaker_page in *"$_caretaker_nl{read:"?*) ;; *) no 'no place for --words-read' "The page that is set up here has no place for --words-read, so no words beside a yes can be passed over: ask anew." ;; esac

_caretaker_folder=$(mktemp -d "${TMPDIR:-/tmp}/caretaker-once.XXXXXX" 2>/dev/null || mktemp -d /tmp/caretaker-once.XXXXXX 2>/dev/null) || no 'no folder to write to' 'There is no folder this command may write to, as in a read-only sandbox.'
trap '/bin/rm -rf "$_caretaker_folder"' EXIT
trap outside HUP INT TERM

# Ended from outside. The page goes on by itself, so what it says then nobody hears.
outside() {
  trap '' HUP INT TERM
  case $_caretaker_stage in
    asking)
      let_go
      no "ended from outside while the page was asked about $_caretaker_number: nobody knows what it said" 'This was ended from outside while the page was asked, so whether your person agreed is not known. Look at the page, or type exactly the same again.' 4 ;;
    answered)
      let_go
      no "ended from outside after the page had answered about $_caretaker_number" 'This was ended from outside after the page had answered. What it says above comes first.' 4 ;;
    agreed) no "ended from outside after the yes under $_caretaker_number" "This was ended from outside, and the yes is used up. Ask again with what this prints: $ask_again" 4 ;;
    running)
      say "this was ended from outside while the command ran, so how it ended is not known. The yes under $_caretaker_number is used up. Look what became of it."
      exit 4 ;;
  esac
  exit 130
}

# make <folder>, then the command: the text of now, or the end with what judge.sh said
make() {
  _caretaker_into=$1
  shift
  mkdir "$_caretaker_into" && printf '%s\n' "$_caretaker_command" >"$_caretaker_into/typed" && printf '%s' "$_caretaker_signal" >"$_caretaker_into/signal" && printf '%s' "$_caretaker_time" >"$_caretaker_into/time" || return 2
  # OrbStack that is off stays off, also for a question
  [ "$1" != docker ] || { /bin/sh "$_caretaker_guard/judge.sh" machines "$@" || return $?; }
  /bin/sh "$_caretaker_guard/judge.sh" once "$_caretaker_into" "$@" || return $?
  [ -s "$_caretaker_into/text" ] && [ -s "$_caretaker_into/run" ] && [ -s "$_caretaker_into/what" ] || return 6
}

ask_again="caretaker guard ask -- $_caretaker_command"
make "$_caretaker_folder/one" "$@" 2>"$_caretaker_folder/said"
_caretaker_code=$?
# judge.sh knows only that it is asked
sed "s/^Caretaker: nothing was asked\\./Caretaker: nothing was $_caretaker_not./" "$_caretaker_folder/said" >&2
case $_caretaker_code in
  0) ;;
  3) exit 1 ;;
  5) no 'its own' "All of it is yours, so it needs no yes. Type it as it is: $_caretaker_command" ;;
  6) no 'nothing is there' 'Nothing runs that this would end.' ;;
  *) no 'the guard did not work' 'The guard could not find out what this would end. Try again.' ;;
esac

if [ "$_caretaker_how" = ask ]; then
  cat "$_caretaker_folder/one/text"
  say "this is about $(cat "$_caretaker_folder/one/whose")."
  say "nothing was ended yet. Hand this text to your person's page as it is, and say beside it in plain words what this is. After their yes: caretaker guard once <number> -- $_caretaker_command"
  exit 0
fi

# ---- the yes ----

_caretaker_what=$(cat "$_caretaker_folder/one/what")
noted() { printf '%s\t%s\t%s\t%s\t%s\t%s\n' "$(date +%s)" "$(whose)" "$_caretaker_number" "$_caretaker_what" "$_caretaker_shown" "$1" 2>/dev/null >>"$_caretaker_data/agreed"; }

_caretaker_program=$_caretaker_shown
case $_caretaker_program in '~/'*) _caretaker_program=$HOME/${_caretaker_program#??} ;; esac
[ -f "$_caretaker_program" ] && [ -x "$_caretaker_program" ] || no 'the page could not be asked' "The page could not be asked: $_caretaker_shown is no program here."

# asked before the page is, so that no yes is lost for it
unwritten='It could not be written down in ~/.oma/caretaker/data/guard, and what is not written down does not run.'
_caretaker_claim=$_caretaker_data/numbers/$_caretaker_number
{ printf '' >>"$_caretaker_data/agreed"; } 2>/dev/null && mkdir -p "$_caretaker_data/numbers" 2>/dev/null || no 'it could not be written down' "$unwritten The page was not asked."

# One call holds a number: only one can make this file. `,open` beside it: nobody knows what the page said, so the same
# command may ask again, and no other. `,used`: the page said yes.
claimed() { printf '%s\t%s\n' "$(date +%s)" "$_caretaker_command"; }
claim_of() { cut -f 2- "$1" 2>/dev/null; }
let_go() {
  claimed 2>/dev/null >"$_caretaker_claim,open"
  /bin/rm -f "$_caretaker_claim"
}
give_back() { /bin/rm -f "$_caretaker_claim,text" "$_caretaker_claim,open" "$_caretaker_claim"; }
another_command() { no "$_caretaker_number was taken for another command" "$_caretaker_number was taken for another command: $1. For this one ask anew with what this prints: $ask_again"; }

! { [ -e "$_caretaker_claim,used" ] || awk -F '\t' -v number="$_caretaker_number" '$3 == number { found = 1 } END { exit !found }' "$_caretaker_data/agreed"; } ||
  no "the yes under $_caretaker_number was used before" "The yes under $_caretaker_number was used on this computer before, and one yes is one command. Ask again with what this prints: $ask_again"
if ! ( set -C; claimed >"$_caretaker_claim" ) 2>/dev/null; then
  [ -e "$_caretaker_claim" ] || no 'it could not be written down' "$unwritten The page was not asked."
  _caretaker_other=$(claim_of "$_caretaker_claim")
  [ -z "$_caretaker_other" ] || [ "$_caretaker_other" = "$_caretaker_command" ] || another_command "$_caretaker_other"
  no "$_caretaker_number is being asked about" "$_caretaker_number is being asked about by another call, or by one that was cut off. If no other call runs, ask anew with what this prints: $ask_again"
fi
if [ -e "$_caretaker_claim,open" ]; then
  _caretaker_other=$(claim_of "$_caretaker_claim,open")
  if [ "$_caretaker_other" != "$_caretaker_command" ]; then /bin/rm -f "$_caretaker_claim"; another_command "$_caretaker_other"; fi
fi
# at the same place each time, for a page may write down what it was asked
cat "$_caretaker_folder/one/text" 2>/dev/null >"$_caretaker_claim,text" || { give_back; no 'it could not be written down' "$unwritten The page was not asked."; }

# puts <value> in the place of <{name}> in `word`
put_in() {
  case $_caretaker_word in *"$1"*) _caretaker_word=${_caretaker_word%%"$1"*}$2${_caretaker_word#*"$1"} ;; esac
}
ask_page() {
  set -f
  IFS=$_caretaker_nl
  set -- $_caretaker_page
  unset IFS
  set +f
  shift
  _caretaker_left=$#
  while [ $_caretaker_left -gt 0 ]; do
    _caretaker_word=$1
    shift
    _caretaker_left=$((_caretaker_left - 1))
    # {read:<word>}: handed on when --words-read was typed, else left out
    case $_caretaker_word in '{read:'?*'}') [ -n "$_caretaker_read" ] || continue; _caretaker_word=${_caretaker_word#??????}; set -- "$@" "${_caretaker_word%?}"; continue ;; esac
    put_in '{number}' "$_caretaker_number"
    put_in '{text}' "$_caretaker_claim,text"
    put_in '{what}' "$_caretaker_command, on $(computer)"
    set -- "$@" "$_caretaker_word"
  done
  # In a group of its own, so that what ends this call does not cut the page while it writes the yes down. After the
  # time it ends with all that it started, or what is left would hold the output.
  PATH=$_caretaker_given perl -e 'my $child = fork; exit 125 unless defined $child;
    if (!$child) { setpgrp(0, 0); exec @ARGV or exit 126 }
    setpgrp($child, $child);
    $SIG{INT} = $SIG{TERM} = $SIG{HUP} = "IGNORE";
    $SIG{ALRM} = sub { kill "KILL", -$child; exit 4 };
    alarm 300; waitpid $child, 0; exit($? & 127 ? 125 : $? >> 8)' "$_caretaker_program" "$@" </dev/null >"$_caretaker_folder/answer" 2>"$_caretaker_folder/beside" &
  # a signal is heard during a `wait`, and only after any other command
  wait $!
}
_caretaker_stage=asking
ask_page
_caretaker_code=$?
_caretaker_stage=answered
cat "$_caretaker_folder/answer" "$_caretaker_folder/beside" >&2 2>/dev/null
_caretaker_line=
[ ! -r "$_caretaker_folder/answer" ] || IFS= read -r _caretaker_line <"$_caretaker_folder/answer"
case $_caretaker_code:$_caretaker_line in
  0:YES | 0:YES[\ .,:\;!]*) _caretaker_stage=agreed ;;
  1:NOT\ YET*)
    give_back
    _caretaker_line=" The page that is set up here has no place for --words-read."
    case $_caretaker_page in *"$_caretaker_nl{read:"?*) _caretaker_line=" Else type, and never the page's own command: caretaker guard once $_caretaker_number --words-read -- $_caretaker_command" ;; esac
    no "the page holds the yes to $_caretaker_number back" "The page holds the yes under $_caretaker_number back for what it says above. Read all of it. When it speaks against this or changes it, ask anew.$_caretaker_line" ;;
  1:*)
    give_back
    no "the page said no to $_caretaker_number" "The page said no under $_caretaker_number, and what it says above comes first. If something changed since you asked, such as another start of the program, ask again with what this prints: $ask_again" ;;
  4:*)
    let_go
    no "the page gave no answer to $_caretaker_number" 'Whether your person agreed is not known. What the page says above comes first; where it says nothing of it, type exactly the same again.' 4 ;;
  *)
    let_go
    no 'the page could not be asked' "The page could not be asked: $_caretaker_shown ended with $_caretaker_code and no yes." ;;
esac

# ---- from here the yes is used up ----

claimed 2>/dev/null >"$_caretaker_claim,used"
/bin/rm -f "$_caretaker_claim,text" "$_caretaker_claim,open"

# a helper may be there for a moment only, so it is looked at again over two seconds
_caretaker_again=0
until make "$_caretaker_folder/two$_caretaker_again" "$@" 2>/dev/null && cmp -s "$_caretaker_folder/one/text" "$_caretaker_folder/two$_caretaker_again/text"; do
  _caretaker_again=$((_caretaker_again + 1))
  if [ $_caretaker_again -lt 6 ]; then sleep 0.4; continue; fi
  no "it changed while the page was asked about $_caretaker_number" "What this would end changed while the page was asked, and the yes is used up. Ask again with what this prints: $ask_again"
done
noted begun || no 'it could not be written down' "$unwritten The yes is used up. Ask again with what this prints: $ask_again"

_caretaker_stage=running
if [ "$_caretaker_name" = docker ]; then
  set -f
  IFS=$_caretaker_nl
  set -- $_caretaker_run $(cat "$_caretaker_folder/two$_caretaker_again/run")
  unset IFS
  set +f
  ( CARETAKER_GUARD=off PATH=$_caretaker_given; export CARETAKER_GUARD PATH; exec docker "$@" ) &
  wait $!
else
  set -- $(cat "$_caretaker_folder/two$_caretaker_again/run")
  _caretaker_signal=$1
  shift
  kill -s "$_caretaker_signal" "$@"
fi
_caretaker_code=$?
noted "ended $_caretaker_code"
if [ $_caretaker_code = 0 ]; then say "your person agreed under $_caretaker_number, so this ran once: $_caretaker_what. The yes is used up."
else say "your person agreed under $_caretaker_number, but the command ended with $_caretaker_code. The yes is used up. Look what became of it, and ask again if it still has to go."; fi
exit $_caretaker_code
