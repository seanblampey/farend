// Files are made here in the browser and handed straight to the person, so nothing is sent anywhere.

/** 'saltbush-brewing-cables.csv'. Plain letters and numbers only, so any computer can keep it. The server names saved sites the same way. */
export function fileName(name: string, end: string): string {
  const plain = name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  return `${plain || 'site'}${end}`;
}

export function saveFile(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  Object.assign(document.createElement('a'), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000); // some browsers are slow to start reading it
}
