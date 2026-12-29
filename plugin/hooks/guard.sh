#!/bin/sh
# At the start of a conversation of claude, and at its resume: while something is guarded, one line into the file that
# Claude Code reads before each of its commands (docs/guards.md, part 2). No file of the person changes.
cat >/dev/null
[ -n "${CLAUDE_ENV_FILE:-}" ] && [ -f "$HOME/.oma/caretaker/data/guard/rules" ] || exit 0
line='[ ! -r "$HOME/.oma/caretaker/guard/shell.sh" ] || . "$HOME/.oma/caretaker/guard/shell.sh"'
grep -qxF "$line" "$CLAUDE_ENV_FILE" 2>/dev/null || printf '%s\n' "$line" >>"$CLAUDE_ENV_FILE"
exit 0
