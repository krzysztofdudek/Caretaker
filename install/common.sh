# What install/up, install/check and install/off share. Not run by itself.
mark='made by Caretaker'
oma=$HOME/.oma/caretaker
program=$oma/program
# outside the program, which is gone for a moment during an update: jobs go through it at any time
wrapper=$oma/job.sh
system=$(uname -s)
label=dev.oma.caretaker
if [ "$system" = Darwin ]; then
  unit=$HOME/Library/LaunchAgents/$label.plist
else
  unit=${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user/caretaker.service
fi

say() { printf '%s\n' "$*"; }
refuse() { say "$*" >&2; exit 1; }
# A file that is there and that Caretaker did not make stays as it is.
foreign() { [ -e "$1" ] || [ -L "$1" ] || return 1; ! grep -qs "$mark" "$1"; }
