# Caretaker: agents that stand

The fourth piece. The whole: [design.md](design.md). How it is put together: [architecture.md](architecture.md), part 10.

Caretaker says which agent stands, since when and why, once, and once that it is over. It only reads: it ends nothing and wakes nobody. What it cannot prove is "not known", and nobody is told.

## 1. Three matters

| Matter | What proves it | Told after | Over |
|---|---|---|---|
| **limit:** the account's limit is used up | the last answer in the agent's own record is a refusal that names the limit, or T3 names the turn's failure `usage_limit` | 5 minutes | an answer whose request began after the refusal, or the hour at which the limit comes back |
| **start:** a start does not end | T3 shows the turn as `starting` | 10 minutes in which Caretaker saw it so | no turn of that agent's program hangs there |
| **turn:** a turn has ended and counts as running | T3 shows the turn as running, and the attempt it runs on as ended | 3 minutes after that end | T3 shows it as ended too |

Minutes are measured ones, so sleep makes nothing older. An end waits 5 minutes too.

**Why 3 minutes:** of 24,867 turns none was shown as running over 15 seconds after its attempt had ended. One that was cost 40 minutes, with 53 messages behind it.

**Only the account's own provider counts.** Codex's record names whose service a session asked (`model_provider`). An answer or a refusal of any but `openai`, such as a stand-in model that a test runs, neither ends the limit of codex nor is told as it. A record without the name counts. Claude Code's records name no provider.

**One word for one cause.** A limit is one matter for each agent's program, however many stand at it, and so are its starts.

**A limit counts also when nobody stands at it,** because the next agent will. **One without an hour** ends silently after a day.

**Some limits hold for one model:** of Claude's kinds all but `five_hour` and `seven_day`. Each is a matter of its own, and only an answer of that model ends it early.

## 2. What looks the same and is not

| State | What proves it | A matter? |
|---|---|---|
| works, also on a long tool call | the agent's program lives and says `busy`; for Codex a turn that began and has no end | No. Nothing tells a slow call from a stuck one |
| rests | it says `idle`, or its last turn has ended | No. It may wait for a background job, a child thread or the queue: **which of them cannot be seen** |
| waits for you | T3 holds an open question, or the last thing in Claude's record is a question without an answer | No. The person was asked already |
| waits in line | T3 shows `queued` or `preparing` | No |
| put aside | T3: put off to a later hour, settled, archived or deleted | No, but one that T3 put off because of the limit stays under `limit` |
| gone | its program has ended and T3 does not have it open | No, and not shown: somebody closed it |
| the computer slept | no minute was measured | No |
| not known | a source could not be read or understood | No |

**Waiting on a lock cannot be told honestly.** It looks like work.

## 3. What can be seen, and where

| | Claude Code | Codex | Copilot, Cursor, Antigravity |
|---|---|---|---|
| works or rests | `~/.claude/sessions/<program>.json` | `~/.codex/sessions/` | only in T3 |
| limit | the session's record | the same | only in T3 |
| the hour it is back | yes | from T3, else sometimes (below) | only in T3 |
| a question to the person | `AskUserQuestion` only | only in T3 | only in T3 |
| start, turn | only in T3 | only in T3 | only in T3 |

**Without T3** there is one matter, the limit, of Claude and Codex.

- **A file in `sessions` is no proof of life.** Of 26 on one computer, 16 were left by ended programs, and one number was another program's by then. Number and start both have to fit.
- **A question for permission in a terminal** may show as `busy`.
- **Codex's record tells the hour in a sentence without a time zone.** Without T3 Caretaker reads it in the zone of the computer that wrote it, which is this one. When it cannot be read, the last figures before the refusal count, when they name one limit and an hour to come. Else it is "not known". A limit that is days away is said with its day.
- **While T3 does not run,** its database shows what was. Nothing is taken from it, and that is no trouble.
- **Only `~/.claude` and `~/.codex` are read,** each as one account.

**None of this is a promise.** These are the programs' own files, of Claude Code 2.1, Codex 0.180 and T3 0.1.18, and any version may change them. What is then not understood is "not known", and `caretaker check` says so.

## 4. Asking

```
$ caretaker agents
Attic, 14:32: 4 of 9 agents stand.

STATE           SINCE  WHO
limit           13:05  “Films in order”, claude, alice/films
limit           13:07  claude, alice/letters
does not start  14:10  “Import”, codex, alice/import
turn ended      14:01  “Garden plan”, claude, alice/garden: T3 shows it as running, 3 messages wait behind it
waits for you   13:40  “Desk”, claude, alice/notes
works           14:31  “Order the shelves”, claude, alice/films
put aside              “Old letters”, claude, alice/letters
not known              cursor, alice/garden

1 more rests.
claude: the weekly limit is used up since 13:05. It is back today at 19:00.
```

It shows the agents whose program lives, and of T3's those that work or stand. One without a title and a project is named by the last two parts of its folder, `~` for the home, and a word says since when: “codex in ~/notes, since 21:48”. One that is gone stands at no limit either. Who was not woken after a limit `rests`, with "stood until the limit came back at 19:00". It ends with 1 while one stands or a limit is used up, else with 0. `--json` folds none. An old look is called old.

`caretaker check` names a source that has not been read for 10 minutes, and ends with 1:

> What T3 shows of its turns has not been understood since 13:20, perhaps after an update of T3. Starts and ended turns are not looked after.

## 5. Who hears

**The next in line,** by the ways of part 5 of the design. The agent itself cannot hear.

> Caretaker, a program, on Attic at 13:11: the weekly limit of claude is used up since 13:05. It is back today at 19:00. 2 conversations stand at it: “Films in order” (alice/films), claude in alice/letters. T3 wakes the first by itself: do not write to it. New work for claude will stand too: wait, or give it to another agent.

> Caretaker, a program, on Attic at 19:06: the weekly limit of claude should be back since 19:00. 1 conversation still stands there: claude in alice/letters. It goes on when somebody writes to it.

> Caretaker, a program, on Attic at 14:20: “Import” (codex, alice/import) has been starting in T3 since 14:10. T3 names no reason. Try codex in a terminal: it says there whether its limit is used up or it wants a sign-in.

> Caretaker, a program, on Attic at 14:05: the turn of “Garden plan” (claude, alice/garden) ended at 14:01, but T3 shows it as running, and 3 messages wait behind it. Before you press stop, save those messages and look which agents it started: stopping has ended such agents and dropped messages.

Of a limit without an hour: "When it is back is not known." Of one model it names the model, and: "New work for claude on that model will stand too." When it cannot be read whether T3 wakes a conversation: "Look first whether T3 wakes it by itself."

Their ends: "claude answers again." · "No start of codex hangs any more." · "T3 shows the turn of “Garden plan” as ended." A word names three conversations at most, and how many more there are. When that agent's limit is known to be used up, the word about a start says so instead of its last two sentences.

**When the next in line cannot read,** because its thread stands or its program's limit is used up, a notification of the system says every word instead. Where the computer shows none, the words wait until that thread can read again. Then it hears them in one message, each with its hour, also what is over by then. `check` says that they wait. Else, what was over before it was told is not told.

**Two computers, one account:** a limit already told here with the same agent, kind and hour is not told again, and neither is its end. Without an hour both are told.

## 6. Settings

```json
"agents": { "limit": true, "start_minutes": 10, "turn_minutes": 3 }
```

`false` or `null` switches one off; with all three off nothing is read. `tell.agents: false` leaves the list and switches the words off.

## 7. What it costs

Once a minute. T3's turns and the files of sessions took 3 ms, with a database of 12 GB, T3's refusals 5. Finding which of 939 records changed took 6. Only what is new in a record is read, at first its last 256 KB: 0.7 s for all. Records older than 8 days are left.

**A question for which that database has no index took 44 seconds.** So Caretaker asks only through T3's own indexes. Without them the answer is "not known".

No text of a conversation is kept or shown.

## 8. How one sees that it works

No trial stops a real agent or uses up a limit.

1. An invented home folder, made with `mktemp -d`, holds a refusal, a start and an ended turn in the real shape. A second Caretaker, with that home and `then` a command that writes a file there, tells each once, and once that it is over.
2. On a real computer, for a day with `tell.agents` off, `caretaker agents` is held beside T3 and the terminals.
3. From real refusals of the last weeks Caretaker reads the hour that the agent had shown.
4. A long test, an open question, a thread put aside, a closed laptop: nobody hears.

## 9. Believed, not tried

That Claude names its limit of five hours `five_hour`; only the weekly one was seen. That a message behind an ended turn is `queued` in T3. Why T3 hangs on `starting` when Codex is at its limit: it was seen, but no record of it was left. How Claude names a limit of one model. That T3 wakes as its settings say. Everything on this page about a Mac.

## 10. Later

- An agent that is `busy` and does nothing.
- Many commands on one lock, where Linux lists who waits.
- A second account in another folder; a sign-in that has run out.
