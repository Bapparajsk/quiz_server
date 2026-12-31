declare global {
    namespace Express {
        interface Request {
            userId: string;
            internalUserId: string | null;
        }
    }
}

export {};