// A program that waits until it is ended. Its marks can be read on a Mac too, which hides those of its own programs.
// It closes its output once it runs, which tells whoever started it that its group is its own by then.
import { closeSync } from 'node:fs';

setInterval(() => {}, 1e6);
closeSync(1);
