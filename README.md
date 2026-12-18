# Studyvane

Study platform for students from 100 level to final year: course pages, notes hub and semester planner.
First school: Adekunle Ajasin University, Akungba-Akoko (AAUA).

- `server/` Express + TypeScript + PostgreSQL API. See `server/README.md`.
- `client/` React + Vite + Tailwind app (cream and chocolate brown theme, light and dark).
- `client-theme/` the standalone Tailwind theme file (already used inside `client/src/index.css`).

## Run it on your computer
1. Set up the server first (`server/README.md`): create the database, `.env`, `npm run migrate`, `npm run seed`, `npm run create-admin`, then `npm run dev` in `server/` (port 4000).
2. In `client/`: `npm install`, then `npm run dev`, and open http://localhost:5173.

The client calls the API through `/api` on its own address (Vite forwards it to port 4000). That keeps the login cookie same-site, and on Vercel the same idea is a rewrite from `/api` to the backend.

## What works now
Sign-up with department dropdown, login, dashboard with the dismissible staff-access banner, staff access request form (class rep or lecturer), your review queue with WhatsApp links and approve or reject, profile, light and dark theme.
Coming next: removing access, courses, notes hub, evidence uploads.
