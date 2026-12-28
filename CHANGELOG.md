# Changelog

## 0.1.3 (2026-12-28)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Added

- `tell.agent` in the settings can be a list of agents, such as `["claude", "codex"]`. Only they get notes, `caretaker check` says nothing about the hooks of the others, and a matter of another agent goes to the next in line.

### Changed

- On a Mac, the programs of the system whose memory nobody may read, and which use under 0.1 core, are one line: "226 programs of the system". Before, each had its own line, in the answer and in the stored minutes.

### Fixed

- When the Node that Caretaker was installed with was gone, `caretaker` ended with an error of the shell. It now says which Node is gone and to run `install/up` again.
- The service could take about 250 MB of memory after a few minutes, more than the 150 MB it allows itself. In an hour of measuring on Linux it now stayed under 120 MB.

## 0.1.2 (2026-12-28)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### For the agent that updates

- **Why:** the door that lets another computer ask now answers only the computers that the settings name.
- **Do:** put their addresses into `door.for` in `~/.oma/caretaker/config/settings.json`, both of them where a computer has an IPv4 and an IPv6 address: `"door": {"port": 4747, "names": false, "for": ["192.0.2.7", "2001:db8::7"]}`.
- **Only when:** the settings hold a `door`. Without one there is nothing to do.
- **Restarts:** none but the one that `install/up` makes. The settings are read every minute.
- **Check:** `caretaker check` no longer says that the door answers no other computer, and `caretaker --on <this computer>` answers on each named one.

### Before you upgrade

- Until `door.for` names them, other computers that ask yours get a 404 and see it as not answering. Calls from your own computer are still answered.
- The program that brings the door to the network has to write the caller's address into `X-Forwarded-For`, as `tailscale serve` does for http and https. Behind one that does not, every caller counts as your own computer and is answered.
- With `"names": true`, titles, projects, folders and names of programs now go only to the computers in `for`.

### Changed

- `caretaker check` shows what Caretaker itself takes as the mean of the last hour. It says "over its limit" only after an hour of measuring.

### Fixed

- `caretaker check` could say that Caretaker was over its limit right after it started, because it judged the one minute in which it first read the disk.
- When an agent's hook had not run yet, `caretaker check` told you to install the plugin, also when it was installed. It now says that the hook runs after the first command of a new conversation.

## 0.1.1 (2026-12-28)

To update, get the new files and run `install/up` again. Settings and measured data stay.

### Changed

- `caretaker --disk` folds folders under 0.5 GB that grew by less than that in a day into one line, "143 smaller ones", with their sum. `--json` still lists each one.
- `caretaker --disk` shows the column "In a day" only once there is a reading at least 12 hours old. Before that it compared with a reading from minutes ago and showed `+0.0 GB`.
- A script started by its whole path is shown, and written down, by its name alone: `node worker.ts` instead of `node /home/alice/tools/worker.ts`.

### Fixed

- Work that waited its turn with `lease` was counted to the conversation that asked for it, and that conversation could get a note about it. It now stands on a line of its own.
- `caretaker --by project` left the disk of a project empty when one of its folders could not be read. It now says "not known".

## 0.1.0 (2026-12-28)

The first version.
