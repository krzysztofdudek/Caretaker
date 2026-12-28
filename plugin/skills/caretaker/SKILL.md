---
name: caretaker
description: Ask Caretaker which conversations, projects and programs take this computer's processor, memory and disk. Use when the computer is slow or its memory or disk is running out, when a note from Caretaker arrives, before you start something heavy, or when Caretaker itself does something wrong.
---

# Caretaker

Caretaker is a service that writes down which conversation of an agent and which project take the computer, and writes to an agent that takes too much. It ends and pauses nothing, and deletes nothing that is not its own.

## What takes the computer

```sh
caretaker                       # now, most first
caretaker --last 8h             # the mean of that time, in m, h or d, up to 60d
caretaker --by project          # one line for each project
caretaker --disk                # the folders, and what each grew by in a day
caretaker --on <computer>       # another computer named in the settings, only now
caretaker --json                # with any of these, for a program
caretaker check                 # whether it works, and what to do when it does not
caretaker --help
```

It exits with 0 when it answered, 1 when it could not or something does not work, and 2 when it did not understand the words.

`not known` means it was not measured. Do not read it as zero, and do not guess whose it is.

If `caretaker` is not on this computer, say so and do not install it.

## A note from Caretaker

It comes after one of your commands and says that your conversation is over a limit of processor, memory or disk.

- End what you started and no longer need, and run fewer things at once.
- Where the command `lease` exists, hand heavy work to it (`lease help`).
- For memory held by files in folders such as `/tmp`, and for the disk, remove files you made and no longer need.

End and remove only what you started or made yourself. What belongs to another conversation or to the person stays; tell the person about it instead.

If you go on as before, somebody else hears about it 10 minutes after the note.

## Reporting a fault

**A fault of Caretaker itself.** When it does something else than its texts say, and doing what `caretaker check` advises does not mend it, report it. Ten lines at most: what you did, what happened, what should have happened, the version, the system, and what `caretaker check` says. Replace every name, address, path and key by an invented one.
When a conversation called "Caretaker • Lead" is among this person's, send the report there. Otherwise look whether the fault is known (`gh issue list -R krzysztofdudek/Caretaker --state all --search "<words>"`, with general words, never a name or a path of the person). When it is not, show the person the exact text, and open the issue only after their yes.
