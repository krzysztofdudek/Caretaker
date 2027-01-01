# Caretaker

Five agents work on your laptop, the fan howls, and none of them says it is theirs. Caretaker knows whose it is, and writes to that agent.

```
$ caretaker
Attic, the minute to 09:35: 12.5 of 14 cores, 30.1 of 48 GB of memory, 45 GB of disk free.
Free memory: 18 GB.

CORES   MEMORY     DISK  WHO
  6.2   2.7 GB   2.0 GB  “Films in order”, claude, alice/films: node run.mjs
  4.0   1.1 GB   2.0 GB  claude, alice/notes: python3 index.py
  0.8   9.0 GB           Photo Editor
  0.6   8.0 GB           Browser
  0.5   8.0 GB           VM Host
  0.2   0.6 GB           container garden-db, alice/garden
  0.0   0.3 GB   2.0 GB  “Garden plan”, codex, alice/garden: codex
  0.0   0.3 GB   2.0 GB  “Old letters”, copilot, alice/letters: copilot
  0.0   0.1 GB           2 smaller ones
  0.2   0.0 GB           whose: not known

The disk was read at 09:01. `caretaker --disk` lists the folders.
```

- **It writes down every minute** which conversation and which project takes processor and memory, and once an hour the disk. Containers count too, and a virtual machine that runs Caretaker too, and that the settings name, is split into its own conversations.
- **It writes to the agent, once.** When a conversation uses over 3 cores for a minute, or holds over 4 GB while memory runs out, or fills a disk that is almost full, its agent reads a note after its next command. You hear only when it still goes on 10 minutes later.
- **What was not measured is "not known".** It never shares a figure out by guess.
- **It says which agents stand.** `caretaker agents` shows whose limit is used up and when it is back, and in T3 which conversation does not start or has ended and still counts as running. Without T3 it sees the limit alone, of Claude Code and Codex.
- **It watches what runs by itself.** Put `caretaker run backup 1d --` before a command in a timer or a crontab, and you hear once when the backup fails or stops running, and once when it works again. A job whose disk or machine is switched off can say so with `--away <code>`: it waits, and nobody is told. It also sees systemd and launchd jobs that nobody prepared.
- **It can brake before the computer stands still.** As installed it only writes down which run of an agent it would pause, and `caretaker pauses` shows that. Switched on, it pauses the heaviest one for 20 seconds at most when the disk or the number of programs runs out, and lets it go. On Linux you can also give each conversation a ceiling of programs. A pause does not help when memory runs out.
- **It checks the queue's figures against its own.** Where the queue Engine Room runs your heavy commands, `caretaker queue` shows for each project the processor time that both measured, and marks a difference over a fifth.
- **It tidies, once you say yes.** `caretaker tidy` lists finished working copies, old temporary files, scratch of ended sessions, old versions and npm's cache, with the reason why each would go or stays. Nothing is removed until you type `caretaker tidy on`. What has unsaved work, is in use, or cannot be told stays. A finished working copy goes whole, also with the files that git ignores there.
- **It keeps agents off what is not theirs, once you say yes.** After `caretaker guard on` an agent ends only programs and containers that it started, and removes no folder that many use. A container that it only started again it may stop, but not remove. The refusal tells it what is its own. On a Mac `caretaker guard on machines` also keeps an agent from starting OrbStack while you have it off. What you type yourself in a terminal is never looked at. If you have a page where agents ask you things, you can let one such command through from there, once. This stops mistakes, not an agent that wants to get around it.
- **It stays on your computer.** No port is open. It writes down the names of programs, never their command lines.

## Install

You need Node 24, on Linux with systemd or on a Mac. The disk, and on a Mac all of the measuring, also needs `python3`.

```
git clone https://github.com/krzysztofdudek/Caretaker
Caretaker/install/up
```

Then the plugin, so that the note reaches the agent. Claude Code:

```
claude plugin marketplace add krzysztofdudek/Caretaker
claude plugin install caretaker@caretaker-marketplace
```

Codex. Afterwards type `/hooks` in it once, and trust the plugin:

```
codex plugin marketplace add krzysztofdudek/Caretaker
codex plugin add caretaker@caretaker-marketplace
```

`install/up` puts the command into `~/.local/bin`, which has to be on your `PATH`. `caretaker check` says whether it works, and what to do when it does not. `Caretaker/install/off` takes it off, with the ceilings it set and the lines in your shell's start files, and leaves what it measured.

The hooks for Claude Code and Codex are in daily use. The plugin also holds hooks for Copilot, Cursor and Antigravity, written by the documentation of those programs. Nobody has tried them yet.

How it works, and every setting: [docs/design.md](docs/design.md).
