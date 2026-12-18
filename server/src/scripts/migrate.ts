import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import { db } from "../db";

async function main() {
  const client = await db.connect();
  try {
    await client.query("CREATE TABLE IF NOT EXISTS migrations (name TEXT PRIMARY KEY)");
    const dir = join(__dirname, "../../migrations");
    for (const name of readdirSync(dir).sort()) {
      const done = await client.query("SELECT 1 FROM migrations WHERE name=$1", [name]);
      if (done.rowCount) continue;
      await client.query("BEGIN");
      await client.query(readFileSync(join(dir, name), "utf8"));
      await client.query("INSERT INTO migrations VALUES ($1)", [name]);
      await client.query("COMMIT");
      console.log("applied", name);
    }
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    client.release();
    await db.end();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
