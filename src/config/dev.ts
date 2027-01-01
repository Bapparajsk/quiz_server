const args = process.argv.slice(2);

export const devConfig = {
    skipAuth: args.includes("--skip-auth"),
    userId: "user_3OF8QWL3HN3LMlav15BvGFO8Eeo"
};