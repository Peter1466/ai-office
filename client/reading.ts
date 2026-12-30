// Which answer the "Read" pill of a chat asked for, until the office that opens has it.
let wanted: { person: string; id: string } | null = null;
const listeners = new Set<() => void>();
export const getWanted = () => wanted;
export function setWanted(next: typeof wanted) {
  wanted = next;
  for (const listener of [...listeners]) listener();
}
export function watchWanted(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
