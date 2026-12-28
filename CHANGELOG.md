# Changelog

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
