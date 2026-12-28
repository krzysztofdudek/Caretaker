import type { Run } from '../../shared/domain/forms.ts';

export type Brake = {
  /** Whether nothing speaks against stopping it now; null: it could not look. */
  may(run: Run): Promise<{ yes: true } | { no: string } | null>;
  /** Stops it for at most `seconds` and gives the hold; null: nothing stands. The release is set up before anything stops. */
  stop(run: Run, seconds: number): Promise<string | null>;
  /** false: something of it still stands. */
  release(hold: string): Promise<boolean>;
  /** The holds that are not let go, also those from before a restart; null: it could not look. */
  holds(): Promise<string[] | null>;
};
