const args = process.argv.slice(2);

export const devConfig = {
    skipAuth: args.includes("--skip-auth"),
    userId: "user_2g7np7Hrk0SN6kj5EDMLDaKNL0S"
};