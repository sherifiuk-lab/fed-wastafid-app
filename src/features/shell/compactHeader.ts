/** Pages that hide the header's top row (name, bell, birthday, points) to give the content room. */
export function isCompactHeaderPath(pathname: string): boolean {
  return pathname.replace(/\/+$/, '') === '/khawater';
}
