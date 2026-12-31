# What a command on the person's yes would end, as the text that they agree to: docs/guards.md, part 11. Read by judge.sh,
# whose names it uses. It writes into the folder `_caretaker_once`: text, run, what, whose. 5: all is the agent's own. 6: nothing is there.

_caretaker_most=20

. "$_caretaker_here/shown.sh" && . "$_caretaker_here/machines.sh" || exit 2

# Never `ps` on Linux: it reckons a start from now, so that the same one may move by a second.
started_at() {
  if [ $_caretaker_mac = 1 ]; then
    _caretaker_at=$(TZ=UTC0 ps -o lstart= -p "$1" 2>/dev/null | sed 's/^ *//; s/ *$//') && [ -n "$_caretaker_at" ] || return 1
    TZ=UTC0 date -j -f '%a %b %d %T %Y' "$_caretaker_at" '+%Y-%m-%d %H:%M:%S UTC' 2>/dev/null
  else
    _caretaker_at=$(sed 's/^.*) //' "/proc/$1/stat" 2>/dev/null | tr '\n' ' ' | cut -d' ' -f20)
    _caretaker_boot=$(sed -n 's/^btime //p' /proc/stat 2>/dev/null)
    _caretaker_ticks=$(getconf CLK_TCK 2>/dev/null)
    case $_caretaker_at:$_caretaker_boot:$_caretaker_ticks in :* | *: | *::* | *[!0-9:]*) return 1 ;; esac
    TZ=UTC0 date -d "@$((_caretaker_boot + _caretaker_at / _caretaker_ticks))" '+%Y-%m-%d %H:%M:%S UTC' 2>/dev/null
  fi
}

# A Mac's `ps` and `lsof` write letters beyond ASCII as numbers unless the language can hold them, and its `ps` knows
# only the name that the program was called by.
_caretaker_letters=LC_ALL=en_US.UTF-8

# The paths that `lsof` said. What cannot be printed it writes as `\n` or `\xe2`.
opened() { sed -n 's/^n//; t yes
d
:yes
s/\\[bfnrt]/?/g; s/\(\\x[0-9a-f][0-9a-f]\)\{1,\}/?/g; p' "$1"; }

file_of() {
  if [ $_caretaker_mac = 1 ]; then
    within "$_caretaker_work/file" env $_caretaker_letters /usr/sbin/lsof -n -P -w -a -p "$1" -d txt -Fn
    opened "$_caretaker_work/file" | head -n 1
  else
    _caretaker_at=$(readlink "/proc/$1/exe" 2>/dev/null)
    # an update may put another file in its place while it runs
    printf '%s' "${_caretaker_at% (deleted)}"
  fi
}

folder_of() {
  if [ $_caretaker_mac = 1 ]; then
    within "$_caretaker_work/cwd" env $_caretaker_letters /usr/sbin/lsof -n -P -w -a -p "$1" -d cwd -Fn && opened "$_caretaker_work/cwd"
  else
    readlink "/proc/$1/cwd" 2>/dev/null
  fi
}

# the number of the container that a program runs in, when this shell does not run in the same one
container_of() {
  [ $_caretaker_mac = 0 ] || return 0
  _caretaker_at=$(sed -n 's/.*\([0-9a-f]\{64\}\).*/\1/p' "/proc/$1/cgroup" 2>/dev/null | head -n 1)
  [ -n "$_caretaker_at" ] && ! grep -q "$_caretaker_at" /proc/$$/cgroup 2>/dev/null || return 0
  printf '%s' "$_caretaker_at"
}

# claims <number> <file> <folder>: what it calls itself when that is another name, a tab, and for an interpreter its
# script. A program can write anything there, so a script is named only when it is a file that is there.
claims() {
  if [ $_caretaker_mac = 1 ]; then env $_caretaker_letters ps -ww -o args= -p "$1" >"$_caretaker_work/args" 2>/dev/null
  else cat "/proc/$1/cmdline" >"$_caretaker_work/args" 2>/dev/null; fi
  ( unset PERL_UNICODE PERL5OPT PERL5LIB
    perl -0777 -e '
      my ($mac, $file, $folder, $from) = @ARGV;
      open(my $in, "<", $from) or exit; my $text = <$in>; exit unless defined $text;
      my $name = $file; $name =~ s/.*\///s;
      my ($calls, @word);
      if ($mac) {
        $text =~ s/\n\z//;
        # its words come joined by spaces, so only its own file can be told from what stands behind it
        if ($text eq $file or index($text, "$file ") == 0) { $calls = $file; $text = substr($text, length $file); $text =~ s/^ // }
        else { $text =~ s/^(\S*) ?//; $calls = $1 }
        @word = split / /, $text, -1;
      } else { @word = split /\0/, $text, -1; pop @word if @word and $word[-1] eq ""; $calls = shift @word; $calls = "" unless defined $calls }
      $calls =~ s/.*\///s; $calls =~ s/^-//;
      $calls =~ s/\s.*//s if $calls ne $name;
      print $calls if $calls ne $name;
      print "\t";
      my $of = lc $name;
      exit unless $of =~ /^(?:node|nodejs|bun|deno|(?:python|pypy|ruby|perl|php|lua|tclsh)[\d.]*|luajit|(?:ba|da|a|z|k|fi)?sh|rscript|osascript)$/;
      while (@word) {
        my $one = $word[0];
        last if $one !~ /^[-+]/;
        if ($one eq "--") { shift @word; last }
        my $known = $of =~ /sh$/ && $of ne "tclsh" ? $one =~ /^(?:[-+][abefhiklmnuvxBCEHPT]+|--(?:login|posix|norc|noprofile))$/
          : $of =~ /^(?:node|nodejs|bun|deno)$/ ? $one =~ /^--(?:[\w-]+=.*|no-warnings|no-deprecation|enable-source-maps|expose-gc|inspect|inspect-brk|watch|trace-warnings|trace-uncaught)$/s
          : $of =~ /^(?:python|pypy)/ ? $one =~ /^-[bBdEiIOPqsSuvx]+$/ : 0;
        @word = (), last unless $known;
        shift @word;
      }
      my @there;
      tr/\t/?/ for @word;
      if (@word and $word[0] ne "" and ($of !~ /^(?:node|nodejs|bun|deno)$/ or $word[0] =~ /[\/.]/)) {
        my $path = shift @word;
        for (;;) {
          push @there, $path if -f ($path =~ /^\// ? $path : "$folder/$path");
          last if !$mac or !@word or length $path > 1000;
          $path .= " " . shift @word;
        }
      }
      print @there != 1 ? "which script is not known" : $there[0] =~ /^\// ? $there[0] : "$there[0], from the folder where it was started"' \
      $_caretaker_mac "$2" "$3" "$_caretaker_work/args" )
}

# family <number>: what it and all below it are, one a line: C a client of Docker, S one that is connected to Docker, I one
# in a container with its number, R the file of one below that may carry containers, E the name of one below from its first minute.
family() {
  awk -v top="$1" '$1 == "A" && !/<defunct>$/ { up[$2] = $3 }
    END { print top; for (p in up) { i = 0; for (q = up[p]; q > 1 && i++ < 256; q = up[q]) { if (q == top) { print p; break } if (!(q in up)) break } } }' "$_caretaker_work/list" >"$_caretaker_work/below" || return 1
  rm -f "$_caretaker_work/files" "$_caretaker_work/ends" "$_caretaker_work/peers" "$_caretaker_work/starts"
  if [ $_caretaker_mac = 1 ]; then
    _caretaker_all=$(tr '\n' ',' <"$_caretaker_work/below")
    within "$_caretaker_work/files" env $_caretaker_letters /usr/sbin/lsof -n -P -w -a -p "${_caretaker_all%,}" -d txt -Fpn
    within "$_caretaker_work/ends" /usr/sbin/lsof -n -P -w -a -U -p "${_caretaker_all%,}" -Fpn
    within "$_caretaker_work/peers" netstat -an -f unix
    TZ=UTC0 ps -A -o pid= -o lstart= >"$_caretaker_work/starts" 2>/dev/null
  else
    within "$_caretaker_work/peers" ss -xnH
  fi
  ( unset PERL_UNICODE PERL5OPT PERL5LIB
    perl -e '
      use POSIX; use Time::Local;
      my ($mac, $work, $self) = @ARGV;
      my $proc = "/proc"; my $early = 60;
      sub text { my ($from) = @_; local $/; open(my $in, "<", $from) or return ""; my $all = <$in>; defined $all ? $all : "" }
      my @all = split /\n/, text("$work/below"); my $top = $all[0];
      my (%args, %file, %start, %docker, %link);
      for (split /\n/, text("$work/list")) { $args{$1} = $2 if /^A +(\d+) +\d+ +\d+ +\d+ +\S+ +\S+ (.*)/ }
      # the end of a connection that Docker holds has the path of the socket, and beside it the number of the other end
      for (split /\n/, text("$work/peers")) {
        next unless m{/(?:docker|podman|containerd)[^/]*\.sock\b};
        if ($mac) { $docker{$1} = 1 if /^([0-9a-f]+) /; next }
        $docker{$1} = 1 if /\.sock\s+\d+\s+\S+\s+(\d+)\s*$/ && $1;
      }
      if ($mac) {
        my $p = 0;
        for (split /\n/, text("$work/files")) { if (/^p(\d+)/) { $p = $1 } elsif (/^n(.*)/) { $file{$p} = $1 unless defined $file{$p} } }
        for (split /\n/, text("$work/ends")) { if (/^p(\d+)/) { $p = $1 } elsif (/^n->0x([0-9a-f]+)/) { $link{$p} = 1 if $docker{$1} } }
        my %month; @month{qw(Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec)} = 0 .. 11;
        for (split /\n/, text("$work/starts")) { $start{$1} = timegm($6, $5, $4, $3, $month{$2}, $7) if /^ *(\d+) +\w+ +(\w+) +(\d+) +(\d+):(\d+):(\d+) +(\d+)/ && exists $month{$2} }
      } else {
        for my $p (@all) {
          my $at = readlink "$proc/$p/exe"; if (defined $at) { $at =~ s/ \(deleted\)\z//; $file{$p} = $at }
          $start{$p} = (split " ", $1)[19] / POSIX::sysconf(&POSIX::_SC_CLK_TCK) if text("$proc/$p/stat") =~ /^.*\) (.*)/s;
          next unless %docker;
          for my $one (glob "$proc/$p/fd/*") { my $to = readlink $one; $link{$p} = 1, last if defined $to && $to =~ /^socket:\[(\d+)\]/ && $docker{$1} }
        }
      }
      my $client = qr/^(?:docker|docker-compose.*|docker-buildx.*|com\.docker\.cli|podman.*|nerdctl.*|ctr|crictl|conmon.*|runc|crun|containerd-shim.*)$/s;
      my $own = $mac ? "" : text("/proc/$self/cgroup");
      for my $p (@all) {
        my @word = map { my $one = $_; $one =~ s/.*\///s; $one } (split " ", defined $args{$p} ? $args{$p} : "")[0, 1];
        $_ = defined $_ ? $_ : "" for @word;
        my $at = defined $file{$p} ? $file{$p} : ""; my $name = $at; $name =~ s/.*\///s; $name = $word[0] if $name eq "";
        s/[\t\n]/?/g for $name, $at;
        if (!$mac and text("$proc/$p/cgroup") =~ /([0-9a-f]{64})(?![\s\S]*[0-9a-f]{64})/ and index($own, $1) < 0) { print "I\t$p\t$name\t$1\n" }
        # Compose 1 is a script of python
        elsif ($name =~ $client or $word[0] =~ $client or $word[1] =~ /^(?:docker|podman)-compose$/ && $name =~ /^python/i) { print "C\t$p\t$name\n" }
        elsif ($link{$p}) { print "S\t$p\t$name\n" }
        next if $p == $top;
        print "R\t$p\t$at\n" if $at ne "";
        # without a start it is gone by now
        print "E\t$p\t$name\n" if defined $start{$p} and defined $start{$top} and $start{$p} - $start{$top} < $early;
      }' $_caretaker_mac "$_caretaker_work" $$ ) >"$_caretaker_work/family"
}

# What it started in its first minute, and what those started. A helper that comes and goes later would make another text of
# it with each look, so of those it says only that there may be some.
below() {
  _caretaker_many=$(grep -c '^E' "$_caretaker_work/family")
  if [ "$_caretaker_many" = 0 ]; then printf 'no program from its first minute.'
  elif [ "$_caretaker_many" -gt 5 ]; then
    for _caretaker_at in 5 10 20 50 100; do [ "$_caretaker_many" -le $_caretaker_at ] || _caretaker_rough=$_caretaker_at; done
    printf 'more than %s programs from its first minute, which may end with it.' $_caretaker_rough
  else
    _caretaker_one=programs
    [ "$_caretaker_many" != 1 ] || _caretaker_one=program
    printf '%s %s from its first minute, which may end with it: %s.' "$_caretaker_many" $_caretaker_one "$(shown "$(sed -n 's/^E.[0-9]*.//p' "$_caretaker_work/family" | sort | awk '{ printf "%s%s", (NR > 1 ? ", " : ""), $0 }')")"
  fi
  printf ' Later ones may end with it too.'
}

# no_client <number> <name>: refuses when it, or one below it, is a client of Docker or runs in a container
no_client() {
  _caretaker_one=$(grep '^[CSI]' "$_caretaker_work/family" | head -n 1)
  [ -n "$_caretaker_one" ] || return 0
  IFS=$_caretaker_tab read -r _caretaker_kind _caretaker_at _caretaker_called _caretaker_in <<END
$_caretaker_one
END
  _caretaker_called=$(shown "$_caretaker_called")
  _caretaker_way="End the container by its name: caretaker guard ask -- docker stop <name>"
  if [ "$_caretaker_at" = "$1" ]; then
    case $_caretaker_kind in
      I) in_container "$_caretaker_in" "$1 $2 runs in the container" ;;
      C) refuse 'a client of Docker' "nothing was asked. $1 $2 is a client of Docker or Compose, and a container may go with it. $_caretaker_way" ;;
      S) refuse 'a client of Docker' "nothing was asked. $1 $2 is connected to Docker, so it counts as a client, and a container may go with it. $_caretaker_way" ;;
    esac
  fi
  _caretaker_said="Below $1 $2 runs $_caretaker_at $_caretaker_called"
  case $_caretaker_kind in
    I) in_container "$_caretaker_in" "$_caretaker_said, in the container" ;;
    C) refuse 'a client of Docker below it' "nothing was asked. $_caretaker_said, a client of Docker or Compose, and a container may go with it. $_caretaker_way" ;;
    S) refuse 'a client of Docker below it' "nothing was asked. $_caretaker_said, which is connected to Docker, so it counts as a client, and a container may go with it. $_caretaker_way" ;;
  esac
}

# carried <file> <in what>: what goes with a program that carries containers, or nothing for every other one
carried() {
  _caretaker_socket=
  case $1 in
    *"$_caretaker_host_app/Contents/MacOS/$_caretaker_host") _caretaker_stops=stop _caretaker_socket=$_caretaker_host_run/docker.sock ;;
    */Docker.app/Contents/MacOS/com.docker.backend | */Docker.app/*/Docker\ Desktop) _caretaker_stops=stop _caretaker_socket=$HOME/.docker/run/docker.sock ;;
    *"$_caretaker_host_app/"* | */Docker.app/*) _caretaker_stops='may stop' ;;
    # the machine itself; what leads one, or lets containers live on without it, only may
    */vfkit | */krunkit | */qemu-system-* | */com.apple.Virtualization.VirtualMachine) _caretaker_stops=stop ;;
    */dockerd | */containerd | */rootlesskit | */colima | */limactl) _caretaker_stops='may stop' ;;
    *) return 0 ;;
  esac
  # what ends above it need not end it
  [ "$2" = it ] || _caretaker_stops='may stop'
  printf 'all containers and machines in %s %s.' "$2" "$_caretaker_stops"
  _caretaker_brief=
  if [ -n "$_caretaker_socket" ] && [ -e "$_caretaker_socket" ] && _caretaker_docker=$(PATH=$_caretaker_given; find_next docker); then
    DOCKER_HOST=unix://$_caretaker_socket
    export DOCKER_HOST
    _caretaker_options=
    if docker_ ps -q; then
      _caretaker_ids=$(cat "$_caretaker_work/out")
      if [ -z "$_caretaker_ids" ]; then _caretaker_brief=none
      elif docker_ inspect --type container --format '{{.Name}} {{.HostConfig.AutoRemove}}' $_caretaker_ids && ! grep -qv '^/[^ ]* \(true\|false\)$' "$_caretaker_work/out"; then
        _caretaker_brief=$(sed -n 's|^/\([^ ]*\) true$|\1|p' "$_caretaker_work/out" | sort | awk '{ printf "%s%s", (NR > 1 ? ", " : ""), $0 }')
        _caretaker_brief=${_caretaker_brief:-none}
      fi
    fi
  fi
  case $_caretaker_brief in
    '') printf ' Those started with --rm may be removed, with their data. Which these are is not known.' ;;
    none) printf ' No container that runs there was started with --rm, so none is removed.' ;;
    *) printf ' Started with --rm, so removed with their data: %s.' "$_caretaker_brief" ;;
  esac
}

# TERM, KILL …, or nothing for one that ends no program
ending() {
  _caretaker_at=$1
  case $_caretaker_at in '') _caretaker_at=TERM ;; '-s '*) _caretaker_at=${_caretaker_at#-s } ;; --signal=*) _caretaker_at=${_caretaker_at#*=} ;; -s?*) _caretaker_at=${_caretaker_at#-s} ;; -*) _caretaker_at=${_caretaker_at#-} ;; esac
  _caretaker_at=$(printf '%s' "$_caretaker_at" | tr '[:lower:]' '[:upper:]')
  _caretaker_at=${_caretaker_at#SIG}
  case $_caretaker_at in
    1 | HUP) echo HUP ;;
    2 | INT) echo INT ;;
    3 | QUIT) echo QUIT ;;
    6 | ABRT) echo ABRT ;;
    9 | KILL) echo KILL ;;
    15 | TERM) echo TERM ;;
    *) printf 'no %s' "$_caretaker_at"; return 1 ;;
  esac
}

no_ending() {
  _caretaker_said=$(shown "${1#no }")
  refuse 'a signal that does not end' "nothing was asked. $_caretaker_said is no signal that ends a program. A yes holds only for ending: HUP, INT, QUIT, ABRT, KILL or TERM."
}

means() {
  case $1 in
    KILL) echo 'KILL. It ends the program at once. What it has not saved is lost.' ;;
    TERM) echo 'TERM. It asks the program to end, and the program may not do it. What it has not saved may be lost.' ;;
    HUP) echo 'HUP. It asks the program to end, and some read their settings again instead. What it has not saved may be lost.' ;;
    INT) echo 'INT. It asks the program to end, as Ctrl-C does, and the program may not do it. What it has not saved may be lost.' ;;
    *) echo "$1. It ends the program, unless that does something else at it. What it has not saved may be lost." ;;
  esac
}

# the first lines of the text, up to what is ended
head_of() { # <End|Stop|Kill|Restart> <how many> <program|container>
  _caretaker_many=$3
  [ "$2" = 1 ] || _caretaker_many=${3}s
  printf '%s %s %s, once.\n\nComputer: %s\nCommand: %s\n' "$1" "$2" "$_caretaker_many" "$(shown "$(computer)")" "$(cat "$_caretaker_once/typed")"
}

no_secret() { ! secret_in "$_caretaker_once/text" || refuse 'what looks like a key or a password' 'nothing was asked. The text would hold what looks like a key or a password, and no such thing goes to a page. Name each program by its number, or each container by its name.'; }

too_many() { refuse 'too many at once' "nothing was asked. More than $_caretaker_most at once is a list that nobody reads. Name the main one alone, or fewer."; }

# judge_programs comes here once every number has its answer: number, own|other|nobody, name, what it is
found_programs() { # <the numbers asked about> <signal as typed>
  _caretaker_signal=$(ending "$2") || no_ending "$_caretaker_signal"
  _caretaker_numbers= _caretaker_count=0
  for _caretaker_pid in $1; do
    case " $_caretaker_numbers " in *" $_caretaker_pid "*) continue ;; esac
    case "$_caretaker_nl$_caretaker_judged" in *"$_caretaker_nl$_caretaker_pid$_caretaker_tab"*) ;; *) refuse 'one that does not run' "nothing was asked. $_caretaker_pid does not run any more. Name only what does." ;; esac
    _caretaker_numbers="$_caretaker_numbers $_caretaker_pid" _caretaker_count=$((_caretaker_count + 1))
  done
  [ $_caretaker_count -gt 0 ] || exit 6
  # what stands above this shell counts also where no agent is found there, as over ssh
  _caretaker_never=$(printf '%s\n' "$_caretaker_judged" | awk -F '\t' -v self=$$ '
    NR == FNR { if ($0 ~ /^A /) { split($0, f, " "); up[f[2]] = f[3] } next }
    !done_ { for (q = self; q > 1 && (q in up) && i++ < 256; q = up[q]) above[q] = 1; done_ = 1 }
    $1 in above { print $1 " " $3 " (the agent itself, or what it runs in)"; exit }
    $4 == "the agent itself" || $4 == "another user" || $4 == "not known" || $4 ~ /^a password question/ { print $1 " " $3 " (" $4 ")"; exit }' "$_caretaker_work/list" -) || refuse 'the list of programs did not come' "$_caretaker_not_listed"
  [ -z "$_caretaker_never" ] || refuse 'what nobody ends' "nothing was asked. $(shown "$_caretaker_never"): nobody ends it, with a yes or without."
  printf '%s\n' "$_caretaker_judged" | grep -qv "${_caretaker_tab}own${_caretaker_tab}" || exit 5
  [ $_caretaker_count -le $_caretaker_most ] || too_many
  for _caretaker_pid in $_caretaker_numbers; do known "$_caretaker_pid"; done
  {
    head_of End $_caretaker_count program
    printf 'Signal: %s\n' "$(means "$_caretaker_signal")"
    cat "$_caretaker_once/list"
  } >"$_caretaker_once/text" || exit 2
  no_secret
  printf '%s\n' "$_caretaker_signal" $_caretaker_numbers >"$_caretaker_once/run" || exit 2
  {
    printf '%s to' "$_caretaker_signal"
    _caretaker_comma=
    for _caretaker_pid in $_caretaker_numbers; do printf '%s %s %s' "$_caretaker_comma" "$_caretaker_pid" "$(name_of "$_caretaker_pid")"; _caretaker_comma=,; done
    echo
  } >"$_caretaker_once/what" || exit 2
  {
    _caretaker_comma=
    for _caretaker_pid in $_caretaker_numbers; do printf '%s%s %s (%s)' "$_caretaker_comma" "$_caretaker_pid" "$(name_of "$_caretaker_pid")" "$(whose_is "$_caretaker_pid" yours 'nobody knows')"; _caretaker_comma=', '; done
  } >"$_caretaker_once/whose" || exit 2
}

name_of() { shown "$(awk -F '\t' -v p="$1" '$1 == p { print $2; exit }' "$_caretaker_once/names")"; }

# whose_is <number> <the word for the agent's own> <the word for one that nothing names>
whose_is() { shown "$(printf '%s\n' "$_caretaker_judged" | awk -F '\t' -v p="$1" -v own="$2" -v nobody="$3" '$1 == p { print ($2 == "own" ? own : ($2 == "nobody" ? nobody : $4)); exit }')"; }

# known <number>: its lines of the text, or the refusal of what may not be asked about
known() {
  _caretaker_called=$(shown "$(printf '%s\n' "$_caretaker_judged" | awk -F '\t' -v p="$1" '$1 == p { print $3; exit }')")
  _caretaker_file=$(file_of "$1")
  # first, for the file of such a program may not be read from outside
  _caretaker_in=$(container_of "$1")
  _caretaker_base=$(shown "${_caretaker_file##*/}")
  [ -z "$_caretaker_in" ] || in_container "$_caretaker_in" "$1 ${_caretaker_base:-$_caretaker_called} runs in the container"
  case $_caretaker_file in /*) ;; *) refuse 'a file that cannot be read' "nothing was asked. The file of $1 $_caretaker_called cannot be read, so nobody can say what it is." ;; esac
  [ "$_caretaker_mac:$_caretaker_base" != 1:security ] || refuse 'what nobody ends' "nothing was asked. $1 security (a password question; ending it would close the login keychain): nobody ends it, with a yes or without."
  family "$1" || refuse 'the list of programs did not come' "$_caretaker_not_listed"
  _caretaker_with=$(carried "$_caretaker_file" it)
  if [ -z "$_caretaker_with" ]; then
    no_client "$1" "$_caretaker_base"
    while IFS=$_caretaker_tab read -r _caretaker_kind _caretaker_at_ _caretaker_one; do
      [ "$_caretaker_kind" = R ] || continue
      _caretaker_with=$(carried "$_caretaker_one" "$_caretaker_at_ $(shown "${_caretaker_one##*/}") below it" </dev/null)
      [ -z "$_caretaker_with" ] || break
    done <"$_caretaker_work/family"
  fi
  _caretaker_start=$(started_at "$1") && [ -n "$_caretaker_start" ] || refuse 'a start that is not known' "nothing was asked. When $1 started is not known, so a yes could reach another program. Try again."
  _caretaker_folder=$(folder_of "$1")
  _caretaker_claims=$(claims "$1" "$_caretaker_file" "$_caretaker_folder")
  _caretaker_script=${_caretaker_claims##*"$_caretaker_tab"} _caretaker_claims=${_caretaker_claims%"$_caretaker_tab"*}
  _caretaker_who=$(whose_is "$1" 'the agent that asks' 'nobody knows who started it')
  _caretaker_below=$(below)
  [ -n "$_caretaker_who" ] && [ -n "$_caretaker_below" ] || refuse 'the list of programs did not come' "$_caretaker_not_listed"
  {
    printf '\nProgram %s: %s\n' "$1" "$_caretaker_base"
    [ -z "$_caretaker_claims" ] || printf '  Calls itself: %s\n' "$(shown "$_caretaker_claims")"
    printf '  File: %s\n' "$(shown "$_caretaker_file")"
    [ -z "$_caretaker_script" ] || printf '  Script: %s\n' "$(shown "$_caretaker_script")"
    printf '  Folder: %s\n  Started: %s\n  Whose: %s\n  Below it: %s\n' "$(shown "${_caretaker_folder:-cannot be read}")" "$_caretaker_start" "$_caretaker_who" "$_caretaker_below"
    [ -z "$_caretaker_with" ] || printf '  With it: %s\n' "$(shown "$_caretaker_with")"
  } >>"$_caretaker_once/list" || exit 2
  printf '%s\t%s\n' "$1" "$_caretaker_base" >>"$_caretaker_once/names" || exit 2
}

# `index`, for Docker leaves out what the container did not set.
# number, name, image, start, whether it runs, whether it goes when it stops, seconds and signal of its stop
_caretaker_fields='{{.Id}}{{"\t"}}{{.Name}}{{"\t"}}{{.Config.Image}}{{"\t"}}{{.State.StartedAt}}{{"\t"}}{{.State.Running}}{{"\t"}}{{.HostConfig.AutoRemove}}{{"\t"}}{{json (index .Config "StopTimeout")}}{{"\t"}}{{with index .Config "StopSignal"}}{{.}}{{end}}'

in_container() { # <the container's number> <what is in it>
  _caretaker_options= _caretaker_called=
  if _caretaker_docker=$(PATH=$_caretaker_given; find_next docker) && docker_ inspect --type container --format "$_caretaker_fields" "$1"; then
    IFS=$_caretaker_tab read -r _caretaker_id _caretaker_called _caretaker_image _caretaker_start _caretaker_running _caretaker_brief _caretaker_rest <"$_caretaker_work/out"
    _caretaker_called=$(shown "${_caretaker_called#/}")
    [ "$_caretaker_id" = "$1" ] || _caretaker_called=
  fi
  _caretaker_said="nothing was asked. $2 ${_caretaker_called:-$(printf '%.12s' "$1")}."
  if [ -z "$_caretaker_called" ]; then _caretaker_said="$_caretaker_said End that by its name instead, so that it is known what goes with it."
  elif [ "$_caretaker_brief" = true ]; then _caretaker_said="$_caretaker_said Docker removes that when it stops, and a yes never holds for removing."
  else _caretaker_said="$_caretaker_said End that instead, so that it is known what goes with it: caretaker guard ask -- docker stop $_caretaker_called"; fi
  refuse 'a program in a container' "$_caretaker_said"
}

# what_happens <stop|kill|restart> <runs> <seconds or null> <signal of its own>
what_happens() {
  if [ "$2" != true ]; then printf 'It does not run now, and Docker starts it.'; return; fi
  _caretaker_time=$(cat "$_caretaker_once/time")
  _caretaker_time=${_caretaker_time:-$3}
  [ "$_caretaker_time" != null ] || _caretaker_time=10
  _caretaker_with=$_caretaker_signal
  if [ ! -s "$_caretaker_once/signal" ]; then _caretaker_with=${4:-TERM}; _caretaker_with=$(shown "${_caretaker_with#SIG}"); fi
  case $1:$_caretaker_with:$_caretaker_time in
    *:KILL:* | *:9:* | stop:*:0 | restart:*:0) printf 'Docker ends it at once, by force. What it has not saved is lost.' ;;
    kill:*) printf 'Docker sends it %s. It may not end at that. What it has not saved may be lost.' "$_caretaker_with" ;;
    *:-*) printf 'Docker sends it %s, and waits as long as it takes. What it has not saved may be lost.' "$_caretaker_with" ;;
    *) printf 'Docker sends it %s, and after %s second%s ends it by force. What it has not saved may be lost.' "$_caretaker_with" "$_caretaker_time" "$([ "$_caretaker_time" = 1 ] || echo s)" ;;
  esac
  [ "$1" != restart ] || printf ' Then Docker starts it again.'
}

# judge_containers comes here with the names, once it is known what is whose
found_containers() { # <stop|kill|restart> <names …>
  _caretaker_verb=$1
  shift
  # the words are checked by once.sh; `kill` alone sends a signal of its own
  _caretaker_signal=$(ending "$(cat "$_caretaker_once/signal")") || no_ending "$_caretaker_signal"
  _caretaker_ids= _caretaker_count=0 _caretaker_whose_= _caretaker_foreign=
  printf '' >"$_caretaker_once/list" || exit 2
  for _caretaker_name in "$@"; do
    docker_ inspect --type container --format "$_caretaker_fields" "$_caretaker_name" || {
      docker_ version --format '{{.Server.Version}}' || refuse 'docker did not answer' "nothing was asked. Docker did not answer, so nobody knows what $_caretaker_name is. Try again."
      refuse 'no such container' "nothing was asked. There is no container $_caretaker_name."
    }
    IFS=$_caretaker_tab read -r _caretaker_id _caretaker_called _caretaker_image _caretaker_start _caretaker_running _caretaker_brief _caretaker_wait _caretaker_own_signal <"$_caretaker_work/out"
    case $_caretaker_id in '' | *[!0-9a-f]*) refuse 'docker did not answer' "nothing was asked. Docker did not say which container $_caretaker_name is. Try again." ;; esac
    case $_caretaker_wait in null | [0-9]* | -[0-9]*) ;; *) refuse 'docker did not answer' "nothing was asked. Docker did not say how long $_caretaker_name gets to end. Try again." ;; esac
    case " $_caretaker_ids " in *" $_caretaker_id "*) continue ;; esac
    _caretaker_called=$(shown "${_caretaker_called#/}")
    # only a clear no lets it go on: with the container its volumes without a name would go
    [ "$_caretaker_brief" = false ] || refuse 'a container that is removed when it stops' "nothing was asked. Docker removes the container $_caretaker_called when it stops, and a yes never holds for removing."
    [ "$_caretaker_running" = true ] || [ $_caretaker_verb = restart ] || refuse 'a container that does not run' "nothing was asked. The container $_caretaker_called does not run."
    _caretaker_ids="$_caretaker_ids $_caretaker_id" _caretaker_count=$((_caretaker_count + 1))
    [ $_caretaker_count -le $_caretaker_most ] || too_many
    _caretaker_one=$(container "$_caretaker_name")
    if [ -z "$_caretaker_one" ]; then _caretaker_one=yours _caretaker_said='the agent that asks'
    else
      _caretaker_foreign=1
      case $_caretaker_one in
        *"${_caretaker_tab}silent$_caretaker_tab"* | *"${_caretaker_tab}circle$_caretaker_tab"*) refuse 'docker did not answer' "nothing was asked. Docker did not answer, so nobody knows whose $_caretaker_called is. Try again." ;;
        *"${_caretaker_tab}another$_caretaker_tab"*) _caretaker_one='another conversation' _caretaker_said=$_caretaker_one ;;
        *"${_caretaker_tab}theirs$_caretaker_tab"*) _caretaker_one='another conversation started it last' _caretaker_said="$_caretaker_one, and nobody knows who made it" ;;
        *) _caretaker_one='nobody knows' _caretaker_said='nobody knows who started it' ;;
      esac
    fi
    {
      printf '\nContainer %s\n  Number: %s\n  Image: %s\n' "$_caretaker_called" "$_caretaker_id" "$(shown "$_caretaker_image")"
      printf '  Started: %s\n  Whose: %s\n' "$(shown "$(printf '%s' "$_caretaker_start" | sed 's/^\([0-9-]*\)T/\1 /; s/Z$/ UTC/')")" "$_caretaker_said"
      printf '  What happens: %s\n' "$(what_happens $_caretaker_verb "$_caretaker_running" "$_caretaker_wait" "$_caretaker_own_signal")"
    } >>"$_caretaker_once/list" || exit 2
    _caretaker_whose_="$_caretaker_whose_${_caretaker_whose_:+, }$_caretaker_called ($_caretaker_one)"
    _caretaker_what="${_caretaker_what_:-$_caretaker_verb}${_caretaker_what_:+,} $_caretaker_called $(printf '%.12s' "$_caretaker_id")"
    _caretaker_what_=$_caretaker_what
  done
  [ $_caretaker_count -gt 0 ] || exit 6
  [ -n "$_caretaker_foreign" ] || exit 5
  docker_ info --format '{{.Name}}' && IFS= read -r _caretaker_engine <"$_caretaker_work/out" && [ -n "$_caretaker_engine" ] || refuse 'docker did not answer' 'nothing was asked. Docker did not say on which computer it is. Try again.'
  case $_caretaker_verb in stop) _caretaker_first_=Stop ;; kill) _caretaker_first_=Kill ;; *) _caretaker_first_=Restart ;; esac
  {
    head_of $_caretaker_first_ $_caretaker_count container
    printf 'Docker: %s\n' "$(shown "$_caretaker_engine")"
    cat "$_caretaker_once/list"
  } >"$_caretaker_once/text" || exit 2
  no_secret
  printf '%s\n' $_caretaker_ids >"$_caretaker_once/run" || exit 2
  printf '%s\n' "$_caretaker_what" >"$_caretaker_once/what" || exit 2
  printf '%s' "$_caretaker_whose_" >"$_caretaker_once/whose" || exit 2
}
