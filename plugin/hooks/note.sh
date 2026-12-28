#!/bin/sh
# note.sh <claude|codex|copilot|cursor|antigravity> [event]
# Runs after every command of an agent: leaves the card of the session for measuring, and hands the agent the note that
# Caretaker left for this conversation, once. The files are those of docs/architecture.md part 5.
host=$1 event=${2:-PostToolUse}
caretaker=$HOME/.oma/caretaker
data=$caretaker/data

# Antigravity counts an empty answer as a failed hook.
nothing() { [ "$host" = antigravity ] && echo '{}'; exit 0; }

if [ ! -d "$caretaker" ]; then cat >/dev/null; nothing; fi
umask 077

session=$(grep -oE '"(session_id|sessionId|conversation_id|conversationId)"[[:space:]]*:[[:space:]]*"[^"\]*"' | head -n 1)
session=${session%\"}
session=${session##*\"}
conversation=${T3CODE_THREAD_ID:-$session}
[ -n "$conversation" ] || nothing

# The agent's program is the nearest parent that is no shell.
card() {
  program=$PPID
  while [ "$program" -gt 1 ]; do
    # shellcheck disable=SC2046
    set -- $(ps -o ppid= -o comm= -p "$program")
    [ $# -ge 2 ] || return
    parent=$1
    shift
    name=${*##*/}
    case ${name#-} in sh | bash | dash | zsh | ash | ksh | fish) program=$parent ;; *) break ;; esac
  done
  [ "$program" -gt 1 ] || return
  started=$(LC_ALL=C TZ=UTC0 ps -o lstart= -p "$program")
  started=${started%"${started##*[! ]}"}
  [ -n "$started" ] || return
  mkdir -p "$data/sessions" &&
    printf '%s\t%s\t%s\t%s\t%s\n' "$host" "$program" "$started" "$now" "$conversation" >"$data/card.$$" &&
    mv "$data/card.$$" "$data/sessions/$session"
}

case $session in
  '' | . | .. | *[!A-Za-z0-9._:-]*) ;;
  *)
    now=$(date +%s)
    written=0
    if [ -f "$data/sessions/$session" ]; then
      tab=$(printf '\t')
      IFS=$tab read -r _ _ _ written _ <"$data/sessions/$session"
    fi
    case $written in '' | *[!0-9]*) written=0 ;; esac
    [ $((now - written)) -le 60 ] || card 2>/dev/null
    ;;
esac

set -- "$data"/notes/*
[ -f "$1" ] || nothing

if command -v sha256sum >/dev/null 2>&1; then sum=$(printf '%s' "$conversation" | sha256sum)
else sum=$(printf '%s' "$conversation" | shasum -a 256); fi
name=$(printf '%.24s' "$sum")
# a note that is 3 minutes old is old news
[ -n "$(find "$data/notes/$name" -mmin -3 2>/dev/null)" ] || nothing

# Moving it first is what makes two hooks at the same moment hand it over once.
mkdir -p "$data/heard" && mv "$data/notes/$name" "$data/heard/$name" 2>/dev/null || nothing

if [ "$host" = copilot ] && [ "$event" = PostToolUseFailure ]; then
  cat "$data/heard/$name"
  exit 2
fi

text=$(tr -d '\000-\010\013-\037' <"$data/heard/$name" |
  sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' -e "s/$(printf '\t')/\\\\t/g" |
  awk '{ printf "%s%s", gap, $0; gap = "\\n" }')

case $host in
  claude | codex) printf '{"hookSpecificOutput":{"hookEventName":"%s","additionalContext":"%s"}}\n' "$event" "$text" ;;
  copilot) printf '{"additionalContext":"%s"}\n' "$text" ;;
  cursor) printf '{"additional_context":"%s"}\n' "$text" ;;
  antigravity) printf '{"injectSteps":[{"systemMessage":{"systemMessage":"%s"}}]}\n' "$text" ;;
esac
