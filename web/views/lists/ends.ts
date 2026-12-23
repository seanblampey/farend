/** 'Packaging switch' and 'port 17', so that when there isn't room the name can give way and the port stays. null when it doesn't end in a port. */
export function splitPort(words: string): { name: string; port: string } | null {
  const [, name, port] = /^(.+) ((?:port|outlet) .{1,16})$/.exec(words) ?? [];
  return port ? { name, port } : null;
}
