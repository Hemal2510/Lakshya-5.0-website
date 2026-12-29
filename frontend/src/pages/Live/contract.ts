export const slug = (value: string) => value.toLowerCase().replaceAll(" ", "-");

export function mergeFixture<T extends { id: string; revision: number; serverTime: string }>(
    current: Record<string, T>, match: T,
) {
    const previous = current[match.id];
    if (previous && (previous.revision > match.revision ||
        (previous.revision === match.revision && previous.serverTime >= match.serverTime))) return current;
    return { ...current, [match.id]: match };
}
