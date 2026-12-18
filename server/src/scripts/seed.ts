// Adds the institution, faculties and departments from seed/*.json. Safe to run again. Usage: npm run seed [-- seed/aaua.json]
import { readFileSync } from "fs";
import { join } from "path";
import { db } from "../db";

type Seed = { institution: string; faculties: { name: string; departments: string[] }[] };

async function main() {
  const file = process.argv[2] ?? join(__dirname, "../../seed/aaua.json");
  const seed: Seed = JSON.parse(readFileSync(file, "utf8"));
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const inst = await client.query(
      `INSERT INTO institutions (name) VALUES ($1) ON CONFLICT (name) DO UPDATE SET name=EXCLUDED.name RETURNING id`,
      [seed.institution],
    );
    const institutionId = inst.rows[0].id;
    let departments = 0;
    for (const f of seed.faculties) {
      const fac = await client.query(
        `INSERT INTO faculties (institution_id, name) VALUES ($1,$2) ON CONFLICT (institution_id, name) DO UPDATE SET name=EXCLUDED.name RETURNING id`,
        [institutionId, f.name],
      );
      for (const name of f.departments) {
        await client.query(
          `INSERT INTO departments (institution_id, faculty_id, name) VALUES ($1,$2,$3) ON CONFLICT (institution_id, name) DO NOTHING`,
          [institutionId, fac.rows[0].id, name],
        );
        departments++;
      }
    }
    await client.query("COMMIT");
    console.log(`Seeded ${seed.institution}: ${seed.faculties.length} faculties, ${departments} departments`);
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
    await db.end();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
