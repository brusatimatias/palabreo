/** Joins class names, skipping empty values (CSS Module lookups can be undefined). */
export function cx(...classNames: (string | false | null | undefined)[]): string {
  return classNames.filter(Boolean).join(' ');
}
