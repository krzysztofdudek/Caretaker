# All that the guard knows of the program that hosts virtual machines on a Mac. docs/guards.md, part 10. Read by shell.sh,
# pass.sh and judge.sh, in sh, bash 3.2 and zsh. While that program runs it starts none, but where a socket is in doubt.
_caretaker_host=OrbStack
# where its sockets are while it runs; the folder stays when it is quit
_caretaker_host_run=${HOME:-}/.orbstack/run
# how the path of its docker socket ends, whoever's home it is in
_caretaker_host_docker=/.orbstack/run/docker.sock
# made anew at each start of a Mac, and written by nobody after it
_caretaker_host_boot=/dev/klog
_caretaker_host_port=32222
_caretaker_host_app=/OrbStack.app
_caretaker_host_id=dev.kdrag0n.MacVirt
_caretaker_host_scheme=orbstack:

# Whether the rule is on, and this computer has that program: `_caretaker_host_watched <the guard's data>`.
_caretaker_host_watched() {
  [ -d "$_caretaker_host_run" ] && [ -r "$1/rules" ] || return 1
  while IFS= read -r _caretaker_host_rule; do
    [ "$_caretaker_host_rule" != machines ] || return 0
  done <"$1/rules"
  return 1
}

# A socket made since the computer started means that it runs. An older one was left by a power cut or a crash, unless
# somebody listens: then only a refused connection says that nobody does. Nothing is sent, and Docker's is asked last.
_caretaker_host_off() {
  set --
  for _caretaker_host_one in "$_caretaker_host_run/vmcontrol.sock" "$_caretaker_host_run"/*.sock; do
    [ -S "$_caretaker_host_one" ] || continue
    [ "$_caretaker_host_one" -ot "$_caretaker_host_boot" ] || return 1
    case $_caretaker_host_one in *"$_caretaker_host_docker") ;; *) set -- "$@" "$_caretaker_host_one" ;; esac
  done
  [ ! -S "$_caretaker_host_run/docker.sock" ] || set -- "$@" "$_caretaker_host_run/docker.sock"
  [ $# -gt 0 ] || return 0
  /usr/bin/perl -e 'use Socket; use Errno; alarm 2;
    for (@ARGV) { socket(my $s, PF_UNIX, SOCK_STREAM, 0) or exit 0; exit 0 if connect($s, pack_sockaddr_un($_)) or !($!{ECONNREFUSED} || $!{ENOENT}) }
    exit 3' "$@" >/dev/null 2>&1 </dev/null
  [ $? = 3 ]
}

# Whether a file with a list of programs, one a line with its words, holds one of its own. Its command and its docker do
# not mean that it runs, nor does the helper that an ssh starts for itself and that can be left hanging.
_caretaker_host_listed() {
  grep -E '^[^ ]*/OrbStack\.app/Contents/(MacOS/OrbStack|.*/OrbStack Helper)( |$)' "$1" | grep -qv '/OrbStack Helper ssh-proxy'
}
