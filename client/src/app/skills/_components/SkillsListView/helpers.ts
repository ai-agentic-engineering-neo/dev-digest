/** Build the /skills URL with `param` set to `id` (or removed), keeping other params. */
export function skillsHref(current: string, param: string, id: string | null): string {
  const sp = new URLSearchParams(current);
  if (id) sp.set(param, id);
  else sp.delete(param);
  const qs = sp.toString();
  return qs ? `/skills?${qs}` : "/skills";
}
