// What one change, and one site, can hold. The same numbers as in schema.ts, so a sheet stops in time and says so.
export const MOST_OPS = 5000;
export const MOST_DEVICES = 5000;
export const MOST_CABLES = 20_000;
export const MOST_ROOMS = 500;
export const MOST_RACKS = 200;

/** A row that can't be used, or not all of it. The number is the one people see in their spreadsheet. */
export type Problem = { row: number; message: string };
export const isFull = (what: 'cables' | 'devices', most: number): string => `A site can hold ${most.toLocaleString('en-AU')} ${what} at most, so this row and everything after it was left out.`;
