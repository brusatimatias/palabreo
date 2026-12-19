/** The room's invite link (§13.2): the app's origin, `/sala/` and the code without the dash. */
export function roomLink(code: string, location: Pick<Location, 'origin'>): string {
  return `${location.origin}/sala/${code}`;
}
