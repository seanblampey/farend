// Why a file can't be read as a workbook. What to do about each is up to whoever shows it.
export type Trouble =
  | 'damaged' // cut short, or changed on the way
  | 'password'
  | 'old' // Excel 97 to 2003
  | 'old-or-password' // the container is the old one, and there is no telling which of the two it holds
  | 'binary' // .xlsb
  | 'numbers' // Apple Numbers
  | 'document' // Word and the like
  | 'zip' // some other files, packed into one
  | 'too-big'; // far more comes out of it than a list of cables or devices could need

export class BookError extends Error {
  why: Trouble;
  constructor(why: Trouble) {
    super(`Not a workbook that can be read: ${why}`);
    this.name = 'BookError';
    this.why = why;
  }
}
export const damaged = (): BookError => new BookError('damaged');
