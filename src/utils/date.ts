export const getLocalDate = (
    timezone: string,
    date: Date = new Date()
): string => {
    const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).formatToParts(date);

    const get = (type: string) =>
        parts.find(part => part.type === type)?.value;

    return `${get("year")}-${get("month")}-${get("day")}`;
};

export const isValidTimezone = (timezone: string): boolean => {
    try {
        new Intl.DateTimeFormat("en-US", { timeZone: timezone }).format();
        return true;
    } catch {
        return false;
    }
};