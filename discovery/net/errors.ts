/** A problem with what was asked for. The message is plain words and safe to show to people as it is. */
export class ScanError extends Error {
  override name = 'ScanError';
}

/** What a scan rejects with when someone stops it. */
export const stopped = (): DOMException => new DOMException('The scan was stopped.', 'AbortError');
