/** Hands someone a file to keep. It is made here in the browser, so nothing is sent anywhere. */
export function saveFile(name: string, what: string | Blob, type = ''): void {
  const url = URL.createObjectURL(typeof what === 'string' ? new Blob([what], { type }) : what);
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000); // some browsers are slow to start reading it
}
