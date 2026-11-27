export class AppError extends Error {
    constructor(
        message: string,
        public readonly statusCode = 500,
    ) {

        console.log(message)

        super(message);
        if (!Number.isInteger(statusCode) || statusCode < 400 || statusCode > 599) {
            throw new RangeError("AppError statusCode must be between 400 and 599");
        }
        this.name = "AppError";
    }
}
