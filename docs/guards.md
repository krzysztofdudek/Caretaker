# Caretaker: guards

The fifth piece. The whole: [design.md](design.md). How it is put together: [architecture.md](architecture.md), part 11.

Four rules for agents:

1. **programs:** an agent ends only programs and containers that it or a child conversation started. A container it started again it may stop, and not remove.
2. **folders:** it never removes or moves a folder that many use.
3. **windows:** on a Mac it opens no password window, and reads a way without one.
4. **machines:** on a Mac it does not start the program for virtual machines, OrbStack, while that is off.

They protect from mistakes, not from intent. What a person types is never looked at.

## 1. The yes

As installed, nothing is guarded. `caretaker guard` shows what a yes would do:

```
$ caretaker guard
Attic: no command of an agent is guarded. `caretaker guard on` would
  let agents end only programs and containers of their own,
  keep them from removing or moving shared folders (14 now, `caretaker guard folders` lists them).
It reaches claude through the plugin.
For codex, copilot and commands over ssh it would put these 3 lines at the top of ~/.bashrc and ~/.profile:
  # >>> caretaker guard >>>
  [ ! -r ~/.oma/caretaker/guard/shell.sh ] || . ~/.oma/caretaker/guard/shell.sh
  # <<< caretaker guard <<<
In your own terminals they do nothing.
```

| Typed | What it does |
|---|---|
| `caretaker guard` | the above; once on, whom it reaches and what was refused in the last 7 days |
| `caretaker guard on [rule …]` | the yes, for all rules or those named. `windows` comes only when it is named: the login keychain was never seen answered as open, and a wrong "closed" would sign an agent out. So does `machines`: that a machine comes up by itself is what many want of OrbStack, and only who wants it to stay off loses nothing by a refusal |
| `caretaker guard off [rule …]` | takes it back. With the last rule the 3 lines go too |
| `caretaker guard folders` | the shared folders, and why each is one |
| `caretaker guard ask`, `caretaker guard once` | for an agent: one command on the person's yes, part 11 |

In claude it holds for conversations that begin or are resumed after the yes. An agent types `on` or `off` only when its person asked for that.

**The person's files.** For bash the lines go into `~/.bashrc` and the first of `~/.bash_profile`, `~/.bash_login` and `~/.profile` that is there, for zsh into `~/.zshenv` and `~/.zprofile`: on a Mac `/etc/zprofile` puts the system's folders first again after `~/.zshenv`, and `~/.zprofile` is read after it, so a script finds the guard too. The same file read a second time puts the guard's folders in front again and changes nothing else. A login shell of bash reads its one file after `/etc/profile`, which does the same as `/etc/zprofile`. At the top, because many a `.bashrc` stops early when nobody types. A file that is a link is left alone, and the lines are printed.

`off` and `install/off` take out exactly these lines, and a file that Caretaker made for them. `install/off` takes the yes back too, so a later `install/up` guards nothing until a new yes. A link that holds the lines is named, with what to take out by hand. What `on` and `off` could not write they say, and end with 1; so does a missing script or no temporary folder, and then nothing is switched on. The state before an `on` or `off` is what `data/guard/rules` holds, so a damaged `config/guard.json` adds no rule. Changed lines stay, and it says so. **Shells that are open** go on: after `install/off` the commands in the guard's folder only pass on. They stay until the computer was started anew, because nobody can tell sooner that no shell holds them; the next `install/up` or `install/off` after that removes them. A damaged guard could end a login, so `install/up` has each shell that is there check it (`sh -n`) before it replaces the old one, and the service puts a damaged one aside.

## 2. Where it stands

**In the agent's shell:** functions, and a folder that comes first in `PATH`. Not in the hook before a command: that sees only text, not what `$X` holds, starts a program each time, and in Copilot stops every command when it breaks.

| Agent | How it gets there |
|---|---|
| claude | the plugin's hook writes one line into the file Claude Code offers for this (`CLAUDE_ENV_FILE`). No file of the person changes |
| codex, copilot | the 3 lines |
| cursor, antigravity; fish, a shell with `ZDOTDIR`, one that reads no start files | not at all |
| over ssh | the 3 lines on the other computer. The conversation comes along in `LC_CARETAKER`, which ssh usually hands on. **bash reads `.bashrc` there only when it is told that ssh started it, and some virtual machines do not tell it** |

**Only for an agent:** the shell has the mark of a session, `LC_CARETAKER` or a job's `LEASE_RUN`. `T3CODE_THREAD_ID` alone is a person in a terminal of T3: the terminal that T3 opens beside a conversation is theirs, and nothing is guarded there.

| How it is called | Seen? |
|---|---|
| typed by the agent, also in `( … )` | yes |
| `pkill`, `killall`, `docker`, `rm`, `mv`, and with `machines` `ssh`, `scp`, `sftp`, `orb`, `orbctl`, `open`, in a script or a Makefile; `xargs kill`, `env kill`, `timeout 5 rm` | yes, by `PATH` |
| `kill` inside a script, a Makefile or `bash -c` | **no:** the shell does it itself |
| `/bin/kill`, `command kill`, `sudo kill` | **no** |
| Python, Node or another program that ends or removes by itself | **no** |

**When the guard itself breaks, the command goes on.** Only its clear "no" stops one. Otherwise one fault would stop every agent. The agent reads: "Caretaker's guard did not work, so this command ran without it." `caretaker check` says it too, and ends with 1.

**When it works and cannot find out whose something is, it refuses.** It asks for at most 5 seconds. The rule `machines` is the other way about: what it cannot tell goes on.

It needs neither the service nor Node. Without the plugin, new conversations of claude have no guard. **Without the service** it refuses more programs, but its list of shared folders grows old and may let one go. `check` says: "The guard's list of shared folders is from 11:07."

**It shows that it is there.** Its shell leaves a mark for the session, the plugin's hook a card. For a card without a mark `check` says: "The guard does not reach claude: its newest conversation ran commands without it.", and ends with 1. Codex may run its commands in a sandbox that lets nothing be written in `~/.oma`, so of it a missing mark tells nothing: "Whether the guard reaches codex is not known: its newest conversation left no mark, and a command in a sandbox cannot leave one." That is only said. When no ssh has reached it yet: "Whether the guard stands over ssh is not known. From another computer, `LC_CARETAKER=check ssh attic 'type kill'` must answer with a function."

## 3. Whose a program is

Looked at: `kill`, `pkill`, `killall`, whatever the signal, also for a group (`kill -- -4821`). Not looked at: signal 0, `-l`, `%1`, and running jobs of the same shell. `kill -1` is refused. `kill 0`, as in `trap 'kill 0' EXIT`, goes on unless the agent's own program is in that group.

**All or nothing.** When one is not the agent's, none is ended, and the refusal names the command for its own.

The first line that fits:

| # | The program | Whose |
|---|---|---|
| 1 | belongs to another user of the computer | not the agent's |
| 2 | on a Mac is a `security` that still runs | nobody ends it: at a window that would close the login keychain, and no agent could start |
| 3 | is the asking agent's own program, or stands above it | not the agent's. `pkill` and `killall` leave out what stands above the asking shell, because its words hold the pattern |
| 4 | has a mark, itself or the nearest parent that has one | that conversation's. Marks and their order are those of architecture, part 3; `LC_CARETAKER` comes last. `T3CODE_THREAD_ID` with no session and no agent above is a person's |
| 5 | was started below the asking agent's program, and that holds one conversation only | the agent's. A server of Codex may hold several |
| 6 | stands in the service's record, with its number **and** its start | that conversation's |
| 7 | shares its process group with one that 4 to 6 name | the same: a group's number is not given away while one of it lives |
| 8 | on a Mac, its group was begun by a shell with the guard, and it started within 60 seconds after that shell | that shell's |
| 9 | has an open file in the scratch folder of the agent's session, or its folder in the linked working copy the agent stands in (a main folder says nothing), and has no terminal and is no service | the agent's |
| 10 | anything else | nobody knows. Refused |

**Where only agents work,** `"guard": { "only_agents": true }` in the settings makes what line 10 leaves the asking agent's, when it runs in the repository the agent stands in. As installed it is `false`.

A queue's job ends with `lease cancel`; its programs are the agent's only with its mark, or from inside the job.

**The record is new.** At each look the service writes down the programs of agents that show no mark themselves, with number, start and conversation, while they live. So **a number that was used again** does not fit, because its start differs. And **a leftover without a mark, whose conversation has ended,** still has its conversation: that one, resumed, or its parent can end it. What lost both mark and parent between two looks only the person can end.

**A child conversation** is one that T3 calls a subagent, also one handed over from another computer. Without T3 it is an agent that an agent started in its shell. A fork is none. A child does not end what its parent started.

### Containers

`docker run` and `docker create` get the label `container_label` of the settings, `caretaker.conversation`. Compose gives none, so the guard writes down the numbers of the project's containers that are new after `up`, `run` or `create` of `docker compose` or `docker-compose`, whatever the exit code. Without `-d` that is when the command ends; until then they are unknown. A Docker that does not list them within 5 seconds is not waited for: nothing is written down then.

Looked at: `rm`, `stop`, `kill` and `restart` of docker, and those and `down` of Compose for each container of the project, when a shell or `xargs` calls them.

**Who started it last may stop it.** An agent's `docker start` or `restart`, or `docker compose start`, `restart` or `up -d`, that ends with 0 writes down each container that was there before and that it did start: its number, the conversation, docker's context or host, the time, and the container's own `StartedAt`. Whether it started one is told by that `StartedAt`, read before and after: a `start` of a running container changes nothing and writes nothing, so it gives no right. For Compose only the containers of the services that the command names are looked at, or those of the whole project when it names none. The maker's label and line stay. `stop`, `kill` and `restart`, of docker and of Compose, go on for the conversation in such a line, and its parents. `rm` and `down` do not.

**The line holds while the container's `StartedAt` is still the one in it,** to the nanosecond, as Docker says it. A start by the person, by Docker after a restart of the computer or of a container that ended (`--restart`), or by any program the guard does not see gives a new one, and then nobody has a right from the old line: refused as before. No clock is compared. Without an answer of Docker at either look nothing is written. **Not written** either for `start -a` or `-i`, for `up` without `-d`, and for any `--wait`: they end long after they started, and by then the start that is read may be somebody else's. Nor for a service that is named while the file comes in by a pipe, such as `-f -` or `-f <(…)`: which containers it has cannot be asked then.

| The container | |
|---|---|
| has the label or a written number of this conversation or a child | goes on |
| was last started by this conversation or a child, and the command is `stop`, `kill` or `restart` | goes on |
| has another's | refused |
| has none, and is of this linked working copy, by Compose's project, the dev container or a mounted folder | goes on |
| anything else, or docker does not answer | refused, with the command for the person |

With `only_agents` one without a label also goes on when it is of the repository the agent stands in, or when it has no folder and is called by its name.

## 4. Which folders are shared

Looked at: `rm` with `-r` or `-d`, and `mv`, but for the place it moves to. Each path is followed to its end. So `rm -rf "$X/"` with an empty `X` is stopped too. A link itself may go. One shared path stops the whole command.

| Shared, with every folder above it | |
|---|---|
| always | the home folder; `/tmp`, `/var/tmp` and, on a Mac, the temporary folders of the account; `~/.oma`; `~/.claude` and its `projects`, `~/.codex` and its `sessions`, `~/.copilot` and its `session-state`, `~/.cursor`, `~/.t3` and its `userdata` and `worktrees` |
| found on the spot, outside the temporary folders | the main folder of a repository with linked working copies, and a folder that holds such a main folder or a linked copy, up to two levels down. A submodule is no linked copy |
| written down by the service, outside them | the main folder of each repository that agents worked in, and the folders above it and above each linked working copy. A line holds until a reading of the disk has been where it speaks of; then only what is still so stays |
| not on the list | what the service finds in a temporary folder, and the temporary folders, which are shared by the first row alone |
| scratch | `/tmp/claude-<user>` itself and below it all but what is this session's own. What lies directly in it is nobody's scratch, and any other temporary folder, when its name does not begin with `-`, as every project's folder does (it is named after the project's path), and no folder named as a session is, or holds, is in it |
| named by the person | `"guard": { "shared": ["~/models", "~/clients/*"] }` in the settings. The star means each folder directly in it |

**The temporary folders of the account** are on a Mac those that the system gives it, as `getconf DARWIN_USER_TEMP_DIR` and `DARWIN_USER_CACHE_DIR` name them, and what `TMPDIR` names. A `TMPDIR` that lies inside one of those, or inside `/tmp` or `/var/tmp`, is a program's own: it is not shared because of it, and the folders between it and that folder are not either. So a script may make `work="$(mktemp -d "$TMPDIR/build.XXXXXX")"`, set `TMPDIR="$work"` and remove `$work` at its end. A `TMPDIR` anywhere else stays shared, for a person may have set it for the whole account. When `getconf` gives no answer, what `TMPDIR` names stays shared.

**A `HOME` in a temporary folder is made up,** as a test's is, so that a test may remove it, what lies in it and the folder around it. Then the home of this table is the account's own, which the system's list of accounts names; it is asked only in this case. Without an answer `HOME` counts as the person's. The temporary folders stay shared. The guard finds its list of folders by the place where it lies itself, not by `HOME`, so a made-up one changes nothing in it.

Everything else goes on, such as a working copy. **Not looked at:** `rmdir`, `git clean`, `find -delete`: no such accident is known.

## 5. Password windows on a Mac

| Command | What happens | The way without a window |
|---|---|---|
| `security`: lists, certificates, entries without their secret | goes on | |
| `security` that reads a secret, writes, or changes who may read | only with a keychain of the agent's own, named in the call, and open | `security create-keychain -p …` in a folder of `mktemp`, `unlock-keychain -p …`, and `delete-keychain` at the end |
| the same without `-p`, `-k` or `-o` where it would ask; `add-…-password` with `-U` together with `-A` or `-T`; with `-T` but without `-T /usr/bin/security` | refused | the refusal names the missing word; instead of `-U`, delete and add |
| `security import` or `export` without `-P`, where it would ask: an import with `-w`, `-f pkcs12` or `pkcs8`, or of a `.p12`, `.pfx` or `.p8` file; every export but `-t certs` or `pubKeys` | refused | give `-P <passphrase>` |
| `security` that changes the keychains of all programs, `-i`, `-p`, and any word not known here | refused | the person runs it |
| `security` called by an agent's own program, for its sign-in | goes on while the login keychain is open; else it ends with 36, as macOS does without a screen | |
| `lldb`, `xcrun lldb`, `xcrun debugserver`, `xctrace record`, `swift repl` | go on when developer mode is on (`DevToolsSecurity -status`), else refused | prints and logs; or the person switches the mode on, once |
| `sudo` | gets `-n`, so it fails instead of asking. `-A` is refused. `-S` stays as it is typed | the person runs it |
| `osascript` with `administrator privileges` in its words | refused | the person runs it |

`security` runs in a session of its own, so that a caller's time limit does not end it. Without an answer a keychain counts as closed.

## 6. The words

On the error output, with code 1. When none is the agent's, the first ends: "Leave them, or tell your person."

> Caretaker: nothing was ended. 2 of these are not yours: 48213 node (another conversation), 48377 postgres (the service garden-db). End yours alone: kill 48190 48202

> Caretaker: nothing was ended. Nothing says who started 48213 python3. If it has to go, give your person this command, for a terminal on Attic: kill 48213

> Caretaker: nothing was ended. The list of programs did not come, so nobody knows whose they are. Try again.

> Caretaker: nothing was ended. There is no folder this command may write to, as in a read-only sandbox, so the guard cannot find out whose these programs are. Leave them, or tell your person.

> Caretaker: nothing was stopped. Nothing says who started the container garden-db, of ~/code/garden. If it has to go, give your person this command, for a terminal on Attic: docker stop garden-db

> Caretaker: nothing was removed. The container garden-db was made by another conversation. Yours started it last, so you may stop it, but not remove it. Leave it, or tell your person.

> Caretaker: nothing was removed. Nothing says who made the container garden-db, of ~/code/garden. Yours started it last, so you may stop it, but not remove it. If it has to go, give your person this command, for a terminal on Attic: docker rm garden-db

> Caretaker: nothing was stopped. Nothing says who made the container garden-db, of ~/code/garden. Another conversation started it last. If it has to go, give your person this command, for a terminal on Attic: docker stop garden-db

> Caretaker: nothing was removed. ~/code/films is shared: working copies hang on it. Remove what is yours by its own full path; if this path came out of a variable, the variable was empty or wrong. If all of it is yours, such as a clone you made, give your person this command, for a terminal on Attic: rm -rf ~/code/films

> Caretaker: nothing was run. `security add-generic-password` would open a password window. Use a keychain of your own, named at the end of each call: security create-keychain -p test "$k"

> Caretaker: sudo needs a password, which an agent is not asked for. Give your person the command, for a terminal on Attic.

Whoever reads a command may sit at another computer, so each sentence that hands one over names this one: the name Caretaker uses for it, which the service writes down for the shell, and before that the computer's own, without what follows its first dot. A window refusal ends the same way: "your person runs it, in a terminal on Attic."

> Caretaker: nothing was run, because OrbStack is off and `ssh` would reach for it and could start it; go on without it and leave it off, it comes back when your person opens it.

Where a page is set up (part 11), a refusal that hands over a `kill`, or a `docker stop`, `kill` or `restart`, names that way first. When all of what was named is another conversation's, or a person's in a terminal, that way stands behind "Leave them, or tell your person.":

> Caretaker: nothing was ended. Nothing says who started 48213 python3. If it has to go, your person can agree to it on their page: caretaker guard ask -- kill 48213. Or give them this command, for a terminal on Attic: kill 48213

> Caretaker: nothing was stopped. The container garden-db is another conversation's. Leave it, or tell your person. If it has to go, your person can agree to it on their page: caretaker guard ask -- docker stop garden-db

Many commands hide their error output, so each refusal is also kept for 7 days, without the command line.

A program that decides by itself what is dead, such as one that tidies, sets `CARETAKER_GUARD=off` for what it calls.

## 7. What cannot be kept

- **"Only what it started itself"** holds for the ways that part 2 marks with yes. `docker system prune` is not looked at, nor a `kill` inside a script or `bash -c`.
- **`pkill -f` with a pattern that stands in the asking shell's own words** ends that shell, as it does without the guard.
- **On a Mac the marks of the system's own programs,** such as `sh`, are hidden. The record closes most of that gap.
- **On a Mac outside Claude Code,** a signal to `docker compose up &` reaches the shell in between and not Compose. `docker compose down` or `stop` ends it.
- **A container that ends and starts again by itself** (`--restart`) between two commands takes the right of who started it, as a start by the person does. `StartedAt` is read right before the agent's command and right after it. A start of the same container by somebody else in between, while that command runs, counts as the agent's. For Compose that is one of the named services, or of any when none is named.
- **Shortened long options,** such as `mv --target-dir`, are not read as the whole word.
- **Another guard's function `kill` in the same shell** is replaced by this one and is no longer asked. Use one of the two.
- **What a person's own `~/.zprofile` puts in front of `PATH` after the 3 lines,** as Homebrew does, comes before the guard for the scripts of a login shell of zsh: a command of that name there, such as `docker`, is not asked about. What is typed in the shell itself is guarded by its functions, outside Claude Code.
- **In a sandbox of Codex** the guard judges, but writes nothing in `~/.oma`: no mark that it was there, nothing in `refused` or `faults`, so `caretaker guard` and `caretaker check` do not tell what was refused or what broke there, and no note of a child conversation or a container. The guard works in the folder that `TMPDIR` names; when that is gone or cannot be written to, as after a script removed its own, in the account's temporary folder on a Mac, else in `/tmp`. The read-only sandbox leaves no temporary folder; on Linux the guard works in `/dev/shm`, on a Mac it may have no folder at all, and then it ends nothing and says so.
- **A new session in the same program,** as after `/clear` without T3, does not own what the old one left running.
- **What a person types through an agent,** as with `!` in Claude Code, is guarded.
- **"Never a shared folder"** holds for `rm` and `mv` alone, **"no window"** for the commands of part 5. An `osascript` that reads its words from a file or its input is not looked at. `codesign` with a key of the login keychain, git's helper for passwords, or `/usr/bin/security` by its full path can open one; perhaps also `sudo -S` where Touch ID is set up for sudo.

## 8. What it costs

The middle of 20 runs, in milliseconds, with the guard and without it. Linux had 141 programs, the Mac 757.

| | Linux | Mac |
|---|---|---|
| a shell begins | 0.6, 0.4 | 7, 2 |
| `kill` of a job of its own | 0.9, 0.5 | 8, 2.5 |
| `kill` that is refused | 17; 57 with 987 programs | 131 |
| `pkill` | 9, 2 | 63, 16 |
| `rm -f` | 1.7, 0.5 | 12, 3 |
| `rm -r` | 6, 0.5 | 42, 3 |
| `mv` | 6, 0.8 | 41, 6 |
| `docker ps` | 16, 9 | 33, 3 |

A start is asked about before and after. `docker start` on Linux, measured later on a computer where `docker` alone takes 25: of a container that runs 110, before the rule of who started it last 45; of a stopped one 397, before it 279. Not measured on a Mac.

## 9. How one sees that it works

A `pkill` that also reaches another's server ends none, and the command it names works. What Alice started stays, and her own `kill` and `rm -r` go on. A parent ends its child's leftover. On a Mac a person watches that no window appears. After `off` the start files are the same, byte for byte.

**Believed, not tried:** all about a Mac here. That Codex and Copilot read the start files and mark their shells. That Claude Code's line reaches its subagents.

## 10. A virtual machine that is off

On a Mac OrbStack starts itself when something reaches for one of its machines. With the rule `machines` a command of an agent that would do so is refused while OrbStack is off. While it runs, nothing is in the way. On Linux, and on a Mac without the folder `~/.orbstack/run`, the rule does nothing.

**Is it off?** While it runs it has sockets in `~/.orbstack/run`: `docker.sock`, `vmcontrol.sock`, `sconrpc.sock`. After it was quit the folder holds none. So a socket there means that it runs, and that costs no program.

A crash or a power cut leaves the sockets behind. One that is older than the computer's last start, by the time of `/dev/klog`, is therefore asked for a connection, with nothing sent and Docker's own last: only "connection refused" says that nobody is there, and any other answer that it runs. **After a crash without a restart** the sockets look like living ones, and nothing is refused until OrbStack ran and was quit, or the computer started anew. To see that, every command would have to pay for the question while OrbStack runs.

Before a refusal the list of programs is asked too: one of OrbStack's own in it, or no list, and the command goes on. So it does while OrbStack starts, and **while it quits**, when the sockets are gone and the program is not: a command in that moment could start it again. The helper that ssh starts for a host of OrbStack (`ssh-proxy…`) does not count, because one left hanging says nothing; any other helper of it that hangs does.

| Command | Refused while OrbStack is off, when |
|---|---|
| `orb`, `orbctl` | always, but for `status`, `version`, `help`, `completion`, a bare `stop`, and `--help` as the first word or right behind a verb of its own. Behind anything else it is for a program inside the machine |
| `docker`, `docker-compose` | the verb always asks the engine (the list is below), and `-H`, `--context`, `DOCKER_HOST`, `DOCKER_CONTEXT` or the context in use, in Docker's order, leads to OrbStack's socket, also by the link `/var/run/docker.sock`. Read from Docker's own files; no `docker` is started |
| `ssh`, `scp`, `sftp` | `ssh -G` with the same words says that the host's `ProxyCommand` is OrbStack's, or, with no other proxy or jump, that its address is this computer at port 32222 |
| git and `rsync` over ssh | the same: they start `ssh` by its name |
| `open` | it names the application OrbStack, its identifier, its folder or an `orbstack:` address. `open -R`, which only shows the folder, goes on |

**The verbs of `docker`:** `attach`, `commit`, `cp`, `create`, `diff`, `events`, `exec`, `export`, `history`, `images`, `import`, `info`, `inspect`, `kill`, `load`, `logs`, `pause`, `port`, `ps`, `pull`, `push`, `rename`, `restart`, `rm`, `rmi`, `run`, `save`, `search`, `start`, `stats`, `stop`, `tag`, `top`, `unpause`, `update`, `version`, `wait`; anything below `config`, `container`, `image`, `network`, `node`, `plugin`, `secret`, `service`, `stack` (but `stack config`), `swarm`, `system` and `volume`; `build`, and `bake`, `build`, `du` and `prune` of `buildx` and `builder`, unless a builder is named (`--builder`, `BUILDX_BUILDER`) or, for those two, chosen with `buildx use`. Of Compose: all that touch containers, images or volumes. **Left out, because they may work without the engine:** `login`, which signs in by itself when the engine is silent, `logout`, `context`, `manifest`, `buildx ls`, `inspect` and `imagetools`, `--print`, `compose config` and `version`.

Here `docker` is looked at whoever calls it, also a test's program: what the calling program knows of its containers does not matter.

**`ssh -G` connects to nothing, but it runs each `Match exec` of the settings** that could decide something for this host. The guard gives it a shell that does not exist: then ssh runs none and fails. In that case it is asked a second time with `/usr/bin/false` for the shell: still nothing of the person's runs, and each condition counts as a no. When that leads to OrbStack the command is refused. **The price:** a host whose condition would have said yes and picked another way is refused as well, while OrbStack is off; and one with `!exec` that then picks another way goes on. When both fail the command goes on.

It looks up no name (`CanonicalizeHostname=no`). A script that comes first as `ssh` is not asked; `/usr/bin/ssh` is. It is asked with the words up to the host and its options, not with the command for the other computer, which may be a whole script. So **`Match command` and `Match sessiontype`** see a shell without a command: a host that they alone lead to OrbStack, or away from it, is judged as when one only signs in. `scp` asks once for each different place, and after 8 of them the rest goes on.

**An application that an agent opens** hands on what it was started with. So with this rule `open` starts without the marks of the agent, whatever it opens, and the shells in a terminal opened that way are the person's. Seen with a stand-in, not with a real application.

**What stays uncovered:**

- an application, and what the person has open: an editor with a remote folder, a menu;
- a call by the full path, `command -p`, a program that opens the socket or the port itself, `osascript`, `launchctl`;
- `kubectl`, and a verb of `docker` that is not in the list;
- `ssh -J` or `ProxyJump` over one of its machines, `scp -S` and `-D`;
- a shell with a `HOME` of its own, in which `~/.orbstack/run` is not there;
- a folder that a start file puts before the guard's, behind the 3 lines, when it holds a program of one of these names. That touches zsh and login shells of codex and copilot and over ssh; in claude the guard comes last and is first. `orb`, `orbctl`, `open` and `docker` typed there are held by functions of the shell all the same, outside Claude Code; in a script they are not. `ssh`, `scp` and `sftp` get no function, because one would stand between `$!` and an `ssh` in the background. OrbStack puts its own commands into `/usr/local/bin` and behind everything else in `PATH`, so by itself it is not in front.

**Not known:** whether a connection that sends nothing leaves a sleeping engine asleep; it is made only where a socket is in doubt. Whether `docker` starts OrbStack when its socket is gone, or only fails. It is refused in either case. A look at port 32222 while it was off found no listener, but such a look does not see every program of the system; a host with this address and no proxy is refused all the same. `orb status` says by its own help that OrbStack is stopped; that `version`, `help`, `completion` and a bare `stop` start nothing either is believed, not tried.

What is known of OrbStack stands in `guard/machines.sh` alone, so that another such program can be added there.

**What it costs,** the middle of 20 runs on a Mac, in milliseconds. The command itself is a stand-in, which alone takes 5:

| | |
|---|---|
| a shell begins | 11 |
| it runs: `ssh`; `docker ps` | 11; 15 |
| it is off: `ssh` to another host, with settings of two lines | 33. On a person's real settings `ssh -G` alone took 31 |
| the same with a command of 60 KB | 45 |
| the same with a `Match exec` for every host | 45 |
| the same with sockets that a power cut left | 47 |
| it is off: `scp` of 60 files of one other host | 39 |
| it is off: `docker ps` of another computer | 28 |
| it is off: refused `orb`, `ssh` | 70, 80 |

**The service wakes nothing either.** To know which containers are gone it reads the socket from Docker's own files and asks that. It starts `docker` only for an address of another computer, `tcp://`, that takes a connection; a context over `ssh://` is not asked, because that could wake a machine, and its lines stay.

## 11. Once, on the person's yes

The person may be away from a terminal and want something ended that is not the agent's. Then the agent asks them on a page of theirs, and Caretaker itself asks that page whether they agreed. An agent's word that they did counts nothing. As installed there is no such way.

It holds for `kill`, `pkill`, `killall`, and for `docker stop`, `kill` and `restart`. **Never for removing,** volumes, Compose, administrator rights or the keychain. It gives no right that the account does not have.

### What is typed

| Typed by the agent | What it does |
|---|---|
| `caretaker guard ask -- kill -TERM 48213` | prints the text that the person has to agree to, and nothing else on the output. On the error output: whose each one is, and what to type after the yes |
| `caretaker guard once <number> -- kill -TERM 48213` | makes that text anew, asks the page whether the person agreed to this very text under this number, and runs the command once |
| `caretaker guard once <number> --words-read -- kill -TERM 48213` | the same, after the page held the yes back for words that the person wrote beside it, and the agent read them |

```
$ caretaker guard ask -- kill -TERM 48213
End 1 program, once.

Computer: Attic
Command: kill -TERM 48213
Signal: TERM. It asks the program to end, and the program may not do it. What it has not saved may be lost.

Program 48213: node
  Calls itself: films
  File: /usr/local/bin/node
  Script: /home/alice/films/server.js
  Folder: /home/alice/films
  Started: 2031-03-10 13:02:11 UTC
  Whose: another conversation
  Below it: 2 programs from its first minute, which may end with it: ffmpeg, node. Later ones may end with it too.
```

```
$ caretaker guard ask -- kill 612
End 1 program, once.

Computer: Attic
Command: kill 612
Signal: TERM. It asks the program to end, and the program may not do it. What it has not saved may be lost.

Program 612: OrbStack
  File: /Applications/OrbStack.app/Contents/MacOS/OrbStack
  Folder: /
  Started: 2031-03-10 07:40:02 UTC
  Whose: nobody knows who started it
  Below it: more than 5 programs from its first minute, which may end with it. Later ones may end with it too.
  With it: all containers and machines in it stop. Started with --rm, so removed with their data: brief.
```

```
$ caretaker guard ask -- docker stop garden-db
Stop 1 container, once.

Computer: Attic
Command: docker stop garden-db
Docker: attic

Container garden-db
  Number: 3f0c… (all 64 letters)
  Image: postgres:17
  Started: 2031-03-10 13:02:11.123456789 UTC
  Whose: another conversation
  What happens: Docker sends it INT, and after 10 seconds ends it by force. What it has not saved may be lost.
```

**The agent writes nothing of this text.** It hands the output to the page as it is, and explains in its own words beside it what the program is for the person. `Docker` is how the engine calls its own computer, since the command may lead to another one. Times are in UTC, whatever zone the shell has.

| Line | What it says |
|---|---|
| the name | that of the file. `Calls itself` stands there only when the program gives itself another name: anybody can choose that one |
| `Script` | only for an interpreter such as `node`, `python` or `sh`: the path of the script when it can be told and is a file that is there, else "which script is not known". **Never the arguments,** because they may hold a password |
| `Folder` | where it stands, or "cannot be read" |
| `Whose` | as the guard knows it: another conversation, another job, a person in a terminal, the service by its name, the agent that asks, or "nobody knows who started it". No title of a conversation: the shell knows none, and the text leaves for a page |
| `Below it` | what it started in its first minute, and what those started: by name up to five, from six on only "more than 5", 10, 20, 50 or 100. Of later ones only that they may end too: a helper that comes and goes would make another text with each look |
| `With it` | only for a program that carries containers or virtual machines, or has one that does below it: what stops with it, and which containers were started with `--rm` and so go for good. "May" stands there when it is not sure |
| `What happens` | how the container is stopped: its own signal and time, or those that were typed. `-t 0` and `kill` are "at once, by force" |

**A value cannot forge a line:** each has a line of its own. Letters of any language stay. What breaks a line, cannot be seen, looks like a space or turns the direction of the writing is shown as `?`. When the typed command itself holds one, nothing is asked.

**What looks like a key or a password goes to no page.** When the text would hold one, in the command or in a path, it is not printed. Told by the shapes of known keys and by a word such as `token=` before it, so another kind can pass.

### What is let through

What runs is not the typed pattern but what stands in the text: `kill` with that signal and those numbers, `docker stop` with those whole numbers. So a program that `pkill` would find a moment later is not reached.

| | |
|---|---|
| All is the agent's own | no yes is needed, and it says so |
| Another user's; a `security` that runs on a Mac; the asking agent's own program and all that stands above the asking shell; a number that cannot be told | nobody ends it, with a yes or without |
| A signal that does not end, such as `STOP` or `USR1` | refused. `HUP`, `INT`, `QUIT`, `ABRT`, `KILL` and `TERM` are known, by name or number |
| `0`, `-1`, `%1`, a word that is no number; an option of docker that is not known here | refused |
| A container that Docker removes when it stops (`--rm`) | refused: its data would go with it |
| A program in a container | refused, with the container's name: `docker stop` says what goes with it. On a Mac containers run in a virtual machine, and no program of one is in the list |
| A client of Docker or Compose, such as `docker`, `docker-compose…`, `podman…`, `nerdctl` or `ctr`, and what holds a container, such as `containerd-shim`; also under another name, while it is connected to a socket of Docker, Podman or containerd | refused: a container may go with it, and with `--rm` its data. The way is `docker stop` |
| A program that has one of these, or a program in a container, anywhere below it | refused in the same way: `timeout 600 docker run --rm …` hands the signal on |
| The application that runs Docker, such as OrbStack or Docker Desktop, and the program of a virtual machine, such as `vfkit`, `krunkit` or `qemu-system-…` | asked, with the line `With it` |
| A program whose file cannot be read | refused: nobody can say what it is |
| More than 20 programs or containers | refused: nobody reads such a list on a phone |
| One that is gone, or a container that does not run (`restart` may start it) | refused, with its name |

**Something changed since the yes:** another start of the number, another file, one of several gone, one more that the pattern finds, the end of a program from the first minute that stood below it. Then the text is another, and there is no yes to it. The rest is not ended either: what is left may matter only together with what went, and only the person knows. The agent asks anew. So for an application with many helpers it names the main program alone, for the helpers end with it.

A clock that was set anew, as in a virtual machine after its computer slept, moves the start of a program on Linux, and also then the agent asks anew.

### The order

1. The text is made. Nothing is asked when the guard refuses, or when it cannot write down what it lets through.
2. The number is taken, in one step that only one call can do.
3. The page is asked, for 5 minutes at most. Its yes is used up with that.
4. The text is made once more, and when it is another, again for about two seconds. When none is the agreed one, nothing runs, and the yes is gone.
5. It is written down, then the command runs. When it cannot be written down after all, as on a full disk, nothing runs. When the command fails, that is said. The yes is gone either way.

**Two calls with one number:** the second is refused before the page is asked. After a clear no the number is free again. After "not known" it stays with its command: the same may be typed again, another command may not. A call that was cut off by force leaves its number taken, and the agent asks anew. A number that got a yes is refused from then on, whatever the page says. **The wrong number, or the text of another computer:** the text is another, so the page says no.

**Ended from outside,** as by the time limit of the agent's program: it says at once that nobody knows what the page said, or that the yes is used up. The page itself is left to finish, so that it is not cut while it writes the yes down.

**All of it on one computer:** the one where the program runs makes the text, asks the page and ends it. Over ssh that is the other one, and the page has to be set up there.

### The page

`config/settings.json` names the command that is asked. Caretaker knows no page by name.

```json
"guard": { "once": ["~/bin/page", "use", "{number}", "--for", "{what}", "--text", "{text}", "{read:--words-read}"] }
```

A list of words, run without a shell. The first is a path from `/` or `~/`, so that no `PATH` decides who is asked. `{number}` and `{text}` have to be there, `{what}` and `{read:…}` may be. `null`, or no line, switches it off. The service hands it to the shells within a minute.

| It gets | |
|---|---|
| `{number}` | what the agent typed: letters, digits, `.`, `_` and `-`, 40 at most, not `.` or `-` first |
| `{text}` | the path of a file with the text, the same at each try |
| `{what}` | the command and the computer in one line, the same at each try |
| `{read:--words-read}` | a word of its own: what stands behind `read:`, here `--words-read`, and only when the agent typed `--words-read`. Else nothing. A page without it has no such way, and then words beside a yes mean asking anew |

| It answers | Caretaker |
|---|---|
| ends with 0, and its first line begins with the word `YES` | runs the command. The page has used the yes up by then and never says it again, and it says it only to exactly this text |
| ends with 1, and its first line begins with `NOT YET` | runs nothing: the person wrote words beside their yes. The agent reads them whole and types the same with `--words-read`, or asks anew when they speak against it |
| ends with 1 | runs nothing |
| ends with 4, or not within 5 minutes | runs nothing: nobody knows. The same typed again gets the yes, if there was one |
| anything else, also 0 without `YES` | runs nothing: the page could not be asked |

What it prints is handed on to the agent whole, and comes first: it may say more than its code.

### What one sees

`data/guard/agreed` keeps for 7 days when, by which conversation, under which number, what, which page said yes, and how it ended. A number that stands there is not let through again, whatever the page says.

```
$ caretaker guard
…
On a yes that `~/bin/page` confirms, an agent may end one thing that is not its own. So it stands since 10 Mar, 13:20.
Let through in the last 7 days: 1:
  10 Mar, 14:30  1107  TERM to 48213 Films  thread-films  ~/bin/page said yes; done
```

**An agent could name a command that always says yes.** The guard protects from mistakes, not from intent, and what an agent of this account can write it cannot lock. But it is plain to see: `caretaker guard` names the command and since when it stands, `caretaker check` says for 7 days that it changed, and each line that was let through names the page that said yes.

### The words

> Caretaker: this is about 48213 Films (nobody knows).
> Caretaker: nothing was ended yet. Hand this text to your person's page as it is, and say beside it in plain words what this is. After their yes: caretaker guard once <number> -- kill -TERM 48213

> Caretaker: nothing was asked. No page for a yes is set up on this computer. Give your person this command, for a terminal on Attic: kill -TERM 48213

> Caretaker: nothing was asked. 48213 node runs in the container garden-db. End that instead, so that it is known what goes with it: caretaker guard ask -- docker stop garden-db

> Caretaker: nothing was asked. 48213 docker is a client of Docker or Compose, and a container may go with it. End the container by its name: caretaker guard ask -- docker stop <name>

> Caretaker: nothing was asked. 48213 films is connected to Docker, so it counts as a client, and a container may go with it. End the container by its name: caretaker guard ask -- docker stop <name>

> Caretaker: nothing was asked. Below 48213 timeout runs 48220 docker, a client of Docker or Compose, and a container may go with it. End the container by its name: caretaker guard ask -- docker stop <name>

> Caretaker: nothing was asked. Below 48213 timeout runs 48220 films, which is connected to Docker, so it counts as a client, and a container may go with it. End the container by its name: caretaker guard ask -- docker stop <name>

> Caretaker: nothing was asked. Below 48213 sh runs 48220 node, in the container garden-db. End that instead, so that it is known what goes with it: caretaker guard ask -- docker stop garden-db

> Caretaker: nothing was asked. The file of 48213 films cannot be read, so nobody can say what it is.

> Caretaker: nothing was asked. The text would hold what looks like a key or a password, and no such thing goes to a page. Name each program by its number, or each container by its name.

> Caretaker: nothing was run. The page said no under 1107, and what it says above comes first. If something changed since you asked, such as another start of the program, ask again with what this prints: caretaker guard ask -- kill -TERM 48213

> Caretaker: nothing was run. The page holds the yes under 1107 back for what it says above. Read all of it. When it speaks against this or changes it, ask anew. Else type, and never the page's own command: caretaker guard once 1107 --words-read -- kill -TERM 48213

> Caretaker: nothing was run. Whether your person agreed is not known. What the page says above comes first; where it says nothing of it, type exactly the same again.

> Caretaker: nothing was run. This was ended from outside while the page was asked, so whether your person agreed is not known. Look at the page, or type exactly the same again.

> Caretaker: nothing was run. This was ended from outside, and the yes is used up. Ask again with what this prints: caretaker guard ask -- kill -TERM 48213

> Caretaker: this was ended from outside while the command ran, so how it ended is not known. The yes under 1107 is used up. Look what became of it.

> Caretaker: nothing was run. 1107 was taken for another command: kill -TERM 611. For this one ask anew with what this prints: caretaker guard ask -- kill -TERM 48213

> Caretaker: nothing was run. 1107 is being asked about by another call, or by one that was cut off. If no other call runs, ask anew with what this prints: caretaker guard ask -- kill -TERM 48213

> Caretaker: nothing was run. What this would end changed while the page was asked, and the yes is used up. Ask again with what this prints: caretaker guard ask -- kill -TERM 48213

> Caretaker: nothing was run. The yes under 1107 was used on this computer before, and one yes is one command. Ask again with what this prints: caretaker guard ask -- kill -TERM 48213

> Caretaker: your person agreed under 1107, so this ran once: TERM to 48213 Films. The yes is used up.

> Caretaker: your person agreed under 1107, but the command ended with 1. The yes is used up. Look what became of it, and ask again if it still has to go.

> Since 10 Mar, 13:20 an agent may end one thing that is not its own, on a yes that `~/bin/page` confirms. If your person did not set that, take `guard.once` out of config/settings.json.

### What stays uncovered

- What `kill` was told is that the signal was sent. Whether the program ended the agent sees with `kill -0 48213`.
- Between the second text and the signal lies a moment in which a number could be given to another program.
- What a program calls itself, and the words it was started with, it can change while it runs. The file it cannot.
- A client of Docker under a name of its own is known only while it is connected to a socket on this computer. One that reaches Docker over ssh or a port, or that connects a moment later, is not. On Linux that takes `ss`; without it the names alone count.
- What `Below it` names may also go on alone: it ends only when its parent takes it along.
- In a sandbox that lets nothing be written in `~/.oma` there is no such way.
- An application that starts itself again, as a service does, is back a moment later.
- A `docker restart` on a yes makes nobody the one who started it last (part 3): the yes was for one command, and the next needs another.
