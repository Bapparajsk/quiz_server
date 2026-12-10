export const PROJECT_TIME_ZONE = "Asia/Kolkata";

export const getLocalDate = (
    date?: Date,
    timeZone = PROJECT_TIME_ZONE,
): string => {
    return new Intl.DateTimeFormat("en-CA", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
    }).format(date ?? new Date());
};
