import { migrate } from "drizzle-orm/libsql/migrator";
import { db } from "./client";

export async function runMigrations(migrationsFolder = process.env.MIGRATIONS_DIR ?? "./drizzle") {
  await migrate(db, { migrationsFolder });
}
