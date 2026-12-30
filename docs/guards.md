# Caretaker: guards

The fifth piece. The whole: [design.md](design.md). How it is put together: [architecture.md](architecture.md), part 11.

Three rules for agents:

1. **programs:** an agent ends only programs and containers that it or a child conversation started.
2. **folders:** it never removes or moves a folder that many use.
3. **windows:** on a Mac it opens no password window, and reads a way without one.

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
| `caretaker guard on [rule …]` | the yes, for all rules or those named. `windows` comes only when it is named: the login keychain was never seen answered as open, and a wrong "closed" would sign an agent out |
| `caretaker guard off [rule …]` | takes it back. With the last rule the 3 lines go too |
| `caretaker guard folders` | the shared folders, and why each is one |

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
| `pkill`, `killall`, `docker`, `rm`, `mv` in a script or a Makefile; `xargs kill`, `env kill`, `timeout 5 rm` | yes, by `PATH` |
| `kill` inside a script, a Makefile or `bash -c` | **no:** the shell does it itself |
| `/bin/kill`, `command kill`, `sudo kill` | **no** |
| Python, Node or another program that ends or removes by itself | **no** |

**When the guard itself breaks, the command goes on.** Only its clear "no" stops one. Otherwise one fault would stop every agent. The agent reads: "Caretaker's guard did not work, so this command ran without it." `caretaker check` says it too, and ends with 1.

**When it works and cannot find out whose something is, it refuses.** It asks for at most 5 seconds.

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

`docker run` and `docker create` get the label `container_label` of the settings, `caretaker.conversation`. Compose gives none, so the guard writes down the numbers of the project's containers that are new after `up`, `run` or `create` of `docker compose` or `docker-compose`, whatever the exit code. Without `-d` that is when the command ends; until then they are unknown.

Looked at: `rm`, `stop`, `kill` and `restart` of docker, and those and `down` of Compose for each container of the project, when a shell or `xargs` calls them.

| The container | |
|---|---|
| has the label or a written number of this conversation or a child | goes on |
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

> Caretaker: nothing was removed. ~/code/films is shared: working copies hang on it. Remove what is yours by its own full path; if this path came out of a variable, the variable was empty or wrong. If all of it is yours, such as a clone you made, give your person this command, for a terminal on Attic: rm -rf ~/code/films

> Caretaker: nothing was run. `security add-generic-password` would open a password window. Use a keychain of your own, named at the end of each call: security create-keychain -p test "$k"

> Caretaker: sudo needs a password, which an agent is not asked for. Give your person the command, for a terminal on Attic.

Whoever reads a command may sit at another computer, so each sentence that hands one over names this one: the name Caretaker uses for it, which the service writes down for the shell, and before that the computer's own, without what follows its first dot. A window refusal ends the same way: "your person runs it, in a terminal on Attic."

Many commands hide their error output, so each refusal is also kept for 7 days, without the command line.

A program that decides by itself what is dead, such as one that tidies, sets `CARETAKER_GUARD=off` for what it calls.

## 7. What cannot be kept

- **"Only what it started itself"** holds for the ways that part 2 marks with yes. `docker system prune` is not looked at, nor a `kill` inside a script or `bash -c`.
- **`pkill -f` with a pattern that stands in the asking shell's own words** ends that shell, as it does without the guard.
- **On a Mac the marks of the system's own programs,** such as `sh`, are hidden. The record closes most of that gap.
- **On a Mac outside Claude Code,** a signal to `docker compose up &` reaches the shell in between and not Compose. `docker compose down` or `stop` ends it.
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

## 9. How one sees that it works

A `pkill` that also reaches another's server ends none, and the command it names works. What Alice started stays, and her own `kill` and `rm -r` go on. A parent ends its child's leftover. On a Mac a person watches that no window appears. After `off` the start files are the same, byte for byte.

**Believed, not tried:** all about a Mac here. That Codex and Copilot read the start files and mark their shells. That Claude Code's line reaches its subagents.
