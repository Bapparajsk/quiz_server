const args = process.argv.slice(2);

export const devConfig = {
    skipAuth: args.includes("--skip-auth"),
    userId: "user_3IVKgJQFPMuzwLvcO7po9EXFA6U"
};