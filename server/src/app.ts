import cookieParser from "cookie-parser";
import cors from "cors";
import express, { ErrorRequestHandler } from "express";
import helmet from "helmet";
import { z, ZodError } from "zod";
import { handle } from "./async";
import { config } from "./config";
import { db } from "./db";
import { accessRouter } from "./routes/access";
import { authRouter } from "./routes/auth";
import { usersRouter } from "./routes/users";

export const app = express();
// Behind a proxy or host (Render, Railway, Nginx), set TRUSTED_PROXY=1 so req.ip is the real client IP
if (process.env.TRUSTED_PROXY) app.set("trust proxy", Number(process.env.TRUSTED_PROXY));
app.use(helmet());
app.use(cors({ origin: config.clientOrigin, credentials: true }));
app.use(express.json({ limit: "100kb" }));
app.use(cookieParser());

app.get("/api/health", (_req, res) => { res.json({ ok: true }); });
app.get("/api/institutions", handle(async (_req, res) => {
  res.json((await db.query("SELECT id, name FROM institutions ORDER BY name")).rows);
}));
app.get("/api/institutions/:id/departments", handle(async (req, res) => {
  const id = z.coerce.number().int().positive().parse(req.params.id);
  const { rows } = await db.query(
    `SELECT f.id AS faculty_id, f.name AS faculty, d.id, d.name
     FROM faculties f JOIN departments d ON d.faculty_id = f.id WHERE f.institution_id=$1 ORDER BY f.name, d.name`,
    [id],
  );
  const faculties = new Map<number, { id: number; name: string; departments: { id: number; name: string }[] }>();
  for (const r of rows) {
    if (!faculties.has(r.faculty_id)) faculties.set(r.faculty_id, { id: r.faculty_id, name: r.faculty, departments: [] });
    faculties.get(r.faculty_id)!.departments.push({ id: r.id, name: r.name });
  }
  res.json([...faculties.values()]);
}));
app.use("/api/auth", authRouter);
app.use("/api/access-requests", accessRouter);
app.use("/api/users", usersRouter);

const onError: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) return void res.status(400).json({ error: "Invalid input", details: err.flatten().fieldErrors });
  if (err.code === "23505") return void res.status(409).json({ error: "That already exists" });
  if (err.code === "23503") return void res.status(400).json({ error: "Invalid reference" });
  if (err.status && err.status < 500) return void res.status(err.status).json({ error: "Bad request" });
  console.error(err);
  res.status(500).json({ error: "Something went wrong" });
};
app.use(onError);
