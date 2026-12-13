import { serve } from "@hono/node-server";
import { app } from "./app";
import { runMigrations } from "./db/migrate";

const port = Number(process.env.PORT ?? 3000);

await runMigrations();

serve({ fetch: app.fetch, port }, (info) => {
  // Never log amounts or account names here.
  console.log(`vermogen api listening on :${info.port}`);
});
