# Working in Caretaker

- Before you write code for a feature or a change, open the skill drawing-board. Say so in every order that hands such work on. Design: `docs/design.md`, and `docs/tidying-and-jobs.md` for the second piece. Architecture: `docs/architecture.md`. Law: `.lawcheck/`. Whoever writes code does not touch the law, new types included.
- Before you speed up, mend, move or take away a test, or touch the simulator, open the skill proving-ground. Say so in every order that hands such work on.
- One thing of both skills is left out here: nobody plants faults or mistakes on purpose, not in the code, the tests, the design or the law. Everything else in them holds. Then a change is tried live on a real computer.
- This repository is public. No real name of a computer, a client, a private project or a person, no address, no key and no path of somebody's disk stands in a file, a test or a commit message. Examples are invented.
- Everything in it is in English. TypeScript that Node 24 runs directly, no packages.
- Comments only for what the code cannot say. No signature of an AI in a commit.
- It never guesses: what was not measured is `null`. It pauses only what `docs/pausing.md` names, and always lets it go. It ends and removes only what `docs/tidying-and-jobs.md` names, after the person's yes; when it does not know, it leaves it.
- A test or a trial works in a folder of its own (`mktemp -d`) and removes it when it ends, also when it fails. Often that folder lies in memory.
- Where the queue `lease` is, whole suites go through it: `lease cpu -- npm test` for the quick one, and before a release `lease cpu --system linux -- npm run test:all` and the same with `macos`. Its settings are in `lease.json`.
