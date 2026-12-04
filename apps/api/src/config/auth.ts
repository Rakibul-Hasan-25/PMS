
import { betterAuth } from "better-auth";
import { pool } from "./database.js";

// Validate required environment variables.
function getRequiredEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(
      `Missing required environment variable: ${name}`
    );
  }

  return value;
}

const frontendOrigin =
  process.env.CLIENT_ORIGIN ?? "http://localhost:3000";

export const auth = betterAuth({
  // Application information
  appName: "Pharmacy Management System",

  // API server address
  baseURL: getRequiredEnv("BETTER_AUTH_URL"),

  // Secret used for authentication security
  secret: getRequiredEnv("BETTER_AUTH_SECRET"),

  // Reuse our existing PostgreSQL connection pool
  database: pool,

  // Frontend origins allowed to communicate with authentication
  trustedOrigins: [frontendOrigin],

  // Email and password authentication
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
  },
});
