export function filterObject<T extends Record<string, unknown>>(
    obj: T
): Partial<T> {
    return Object.fromEntries(
        Object.entries(obj).filter(
            ([, value]) => value !== undefined && value !== null
        )
    ) as Partial<T>;
}

export function isEmptyObject(obj: object): boolean {
  return Object.keys(obj).length === 0;
}