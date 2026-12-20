const args = process.argv.slice(2);

export const devConfig = {
    skipAuth: args.includes("--skip-auth"),
    userId: "user_3Ney2bUX49Vf932KWcZ7iThIzkf"
};