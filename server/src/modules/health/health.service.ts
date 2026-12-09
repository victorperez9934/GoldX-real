import { env } from "../../config/env.js";
import { prisma } from "../../lib/prisma.js";

export type HealthReport = {
  status: "ok" | "degraded";
  service: "goldx-api";
  timestamp: string;
  database: "up" | "down";
  uptimeSeconds?: number;
  environment?: string;
  node?: string;
};

const DATABASE_TIMEOUT_MS = 4000;

async function pingDatabase(): Promise<"up" | "down"> {
  try {
    await Promise.race([
      prisma.$queryRaw`SELECT 1`,
      new Promise<never>((_resolve, reject) => {
        setTimeout(() => reject(new Error("Database ping timed out")), DATABASE_TIMEOUT_MS);
      }),
    ]);
    return "up";
  } catch {
    return "down";
  }
}

export async function getHealth(verbose: boolean): Promise<HealthReport> {
  const database = await pingDatabase();

  return {
    status: database === "up" ? "ok" : "degraded",
    service: "goldx-api",
    timestamp: new Date().toISOString(),
    database,
    ...(verbose
      ? {
          uptimeSeconds: Math.round(process.uptime()),
          environment: env.NODE_ENV,
          node: process.version,
        }
      : {}),
  };
}
