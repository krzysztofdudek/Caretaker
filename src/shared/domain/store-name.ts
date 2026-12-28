import { fault } from './fault.ts';

/** A name in the store as plain parts between slashes. One that leads out of the store is a defect. */
export function storeName(name: string): string {
  const parts = name.split('/').filter((part) => part !== '' && part !== '.');
  if (name.startsWith('/') || name.includes('\0') || parts.includes('..') || !parts.length) throw fault(`the name ${JSON.stringify(name)} leads out of the store`);
  return parts.join('/');
}
