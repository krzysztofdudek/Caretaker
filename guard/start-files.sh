#!/bin/sh
# start-files.sh look|put|take: the 3 lines in the person's start files, whole or not at all, with the rights the file had.
# For each file: its state, a tab, the path. docs/guards.md, part 1.
export LC_ALL=C
word=${1:-look}
[ -n "${HOME:-}" ] && [ -d "$HOME" ] || exit 1
made=$HOME/.oma/caretaker/data/guard/made

open='# >>> caretaker guard >>>'
middle='[ ! -r ~/.oma/caretaker/guard/shell.sh ] || . ~/.oma/caretaker/guard/shell.sh'
close='# <<< caretaker guard <<<'

say() { printf '%s\t%s\n' "$1" "$2"; }

# none, there (our lines word for word, however often) or changed
held() {
  [ -f "$1" ] || { echo none; return; }
  awk -v open="$open" -v middle="$middle" -v close_="$close" '
    $0 == open { opens++; at = NR; m = 0; next }
    at && NR == at + 1 && $0 == middle { m = 1; next }
    at && NR == at + 2 && m && $0 == close_ { whole++; next }
    $0 == close_ || index($0, "caretaker/guard/shell.sh") { other++ }
    END { print (!opens && !other) ? "none" : (opens == whole && !other) ? "there" : "changed" }' "$1"
}

# replace <file> <new content in a file>: the file is the old one or the new one, never a part, and nothing is left beside it
replace() {
  beside=$1.caretaker.$$
  if [ -e "$1" ] && ! cp -p "$1" "$beside"; then rm -f "$beside"; return 1; fi
  cat "$2" >"$beside" && mv -f "$beside" "$1" && return 0
  rm -f "$beside"
  return 1
}

# A file without write rights was closed on purpose: it stays, and is named with what to do by hand.
closed() {
  [ ! -w "$1" ] || return 1
  printf 'Caretaker: %s has no write rights and was left. %s these lines by hand:\n%s\n%s\n%s\n' "$1" "$2" "$open" "$middle" "$close" >&2
  say failed "$1"
}

put_into() {
  file=$1
  if [ -L "$file" ]; then say link "$file"; return; fi
  new=1
  [ ! -e "$file" ] || new=0
  # the copy that is judged is the one that is written back, so a change in between cannot double the lines
  : >"$work.was" || { say failed "$file"; return; }
  [ $new = 1 ] || cat "$file" >"$work.was" || { say failed "$file"; return; }
  case $(held "$work.was") in
    there) say there "$file"; return ;;
    changed) say changed "$file"; return ;;
  esac
  [ $word = put ] || { say would "$file"; return; }
  if [ $new = 0 ] && closed "$file" Put; then return; fi
  { printf '%s\n%s\n%s\n' "$open" "$middle" "$close"; cat "$work.was"; } >"$work" || { say failed "$file"; return; }
  if replace "$file" "$work"; then
    [ $new = 0 ] || { mkdir -p "${made%/*}" && printf '%s\n' "$file" >>"$made"; }
    say put "$file"
  else
    say failed "$file"
  fi
}

take_from() {
  file=$1
  [ -f "$file" ] || return 0
  case $(held "$file") in
    none) return 0 ;;
    changed) say changed "$file"; return ;;
  esac
  if [ -L "$file" ]; then say link "$file"; return; fi
  if closed "$file" Remove; then kept=1; return; fi
  # perl, as sed and awk add a line break at the end of a file that had none
  OPEN=$open MIDDLE=$middle CLOSE=$close perl -0777 -pe 's/^\Q$ENV{OPEN}\E\n\Q$ENV{MIDDLE}\E\n\Q$ENV{CLOSE}\E(?:\n|\z)//mg' "$file" >"$work" || { kept=1; say failed "$file"; return; }
  if [ ! -s "$work" ] && [ -r "$made" ] && grep -qxF "$file" "$made"; then
    rm -f "$file" && say taken "$file" || { kept=1; say failed "$file"; }
  elif replace "$file" "$work"; then
    say taken "$file"
  else
    { kept=1; say failed "$file"; }
  fi
}

work=$(mktemp "${TMPDIR:-/tmp}/caretaker-start.XXXXXX") || exit 1
trap 'rm -f "$work" "$work.was"' EXIT
trap 'exit 1' HUP INT TERM

# One at a time. The lock belongs to the open file, so the system lets it go when its holder is gone.
if [ $word != look ]; then
  mkdir -p "${made%/*}" && exec 9>>"${made%/*}/start-files.lock" || exit 1
  perl -e 'use Fcntl ":flock"; alarm 10; open my $lock, ">&=", 9 or exit 1; flock $lock, LOCK_EX or exit 1' || exit 1
fi

case $word in
  look | put)
    put_into "$HOME/.bashrc"
    login=$HOME/.profile
    for name in .profile .bash_login .bash_profile; do
      if [ -e "$HOME/$name" ] || [ -L "$HOME/$name" ]; then login=$HOME/$name; fi
    done
    put_into "$login"
    # after .zshenv a login shell of macOS puts its own folders first again, and .zprofile is read after that
    if command -v zsh >/dev/null 2>&1; then put_into "$HOME/.zshenv"; put_into "$HOME/.zprofile"; fi ;;
  take)
    kept=0
    for name in .bashrc .bash_profile .bash_login .profile .zshenv .zprofile; do take_from "$HOME/$name"; done
    # while a file could not be cleared, the next take has to know which files were made here
    [ $kept = 1 ] || rm -f "$made" ;;
  *) echo 'usage: start-files.sh look|put|take' >&2; exit 2 ;;
esac
