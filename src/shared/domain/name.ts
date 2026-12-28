import { createHash } from 'node:crypto';

/** The name of a conversation in the files of `data/`, and what stands for its id where names are not told. */
export const nameOf = (conversation: string): string => createHash('sha256').update(conversation).digest('hex').slice(0, 24);
