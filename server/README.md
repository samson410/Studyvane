# Studyvane API

## Run it
1. `npm install`
2. Create a PostgreSQL database called `studyvane`.
3. Copy `.env.example` to `.env` and fill it in (`REQUIRE_STAFF_2FA=false` for the MVP).
4. `npm run migrate` (creates the tables)
5. `npm run seed` (adds AAUA with its 10 faculties and 73 departments; safe to run again)
6. `npm run create-admin` (the first one you make is the **owner** super admin)
7. `npm run dev`, then open http://localhost:4000/api/health

Tests create and first delete `@example.com` users, so point DATABASE_URL at a throwaway database:
`npm test` (staff two-step login on) and `npm run test:mvp` (off). Run migrate and seed on that database first.

## How staff access works
- Everyone signs up as a **student**, choosing their department from the list. Nobody can claim a staff role at sign-up.
- A student sends an **access request** (class rep or lecturer) with their WhatsApp/phone number, answers to a few questions and a consent tick.
- Rules: one pending request per person, at most 3 submissions per 24 hours, rejected people can apply again.
- The **super admin** reviews the queue (each request has a WhatsApp link), then approves or rejects with an optional reason. On approval the person's sessions end and their role changes.
- **Class reps** have a department and intake year set by the admin (their level is worked out from it, and can't be edited from the profile). Each department and class has one `rep` and one `assistant`; a third person is refused until the current one is removed.
- The first super admin made with `npm run create-admin` is the **owner** (`is_owner`). The owner protections (others can't remove or change them) are enforced when remove/suspend features are built.

## Endpoints
| Method | Path | Who |
|---|---|---|
| GET | /api/institutions, /api/institutions/:id/departments | anyone (departments grouped by faculty) |
| POST | /api/auth/signup `{ email, password, fullName, institutionId, departmentId, level }` | anyone |
| POST | /api/auth/login, refresh, logout | anyone (5 wrong logins lock for 5 min) |
| GET, PATCH | /api/users/me | logged in |
| POST | /api/access-requests | students (see form fields below) |
| GET | /api/access-requests/mine | logged in |
| GET | /api/access-requests?status=pending | super admin |
| POST | /api/access-requests/:id/review `{ approve, note?, departmentId?, level?, position? }` | super admin |
| GET | /api/users/audit | super admin |

Access request fields: `requestedRole` ("course_rep" or "lecturer"), `phone`, `consent: true`, `departmentId`, plus
- class rep: `level`, `position` ("rep" or "assistant"), `appointedBy`, `referee`
- lecturer: `title`, `courses`, optional `staffEmail`

## Security
- **Passwords:** 8+ characters with upper case, lower case and a number; common passwords (and easy variants like `P@ssw0rd1`) and passwords containing the name or email are rejected. Stored as bcrypt hashes (cost 12).
- **Lockouts:** 5 wrong logins lock that email on that device for 5 minutes. The second step has its own lockout.
- **Admins:** nobody can become an admin through the API. Only the server owner can, with `npm run create-admin`.
- **Staff two-step login (authenticator app), off for the MVP:** set `REQUIRE_STAFF_2FA=true` and `TOTP_ENCRYPTION_KEY` to turn it on. It will be replaced by the email OTP login. When on: `POST /api/auth/2fa/setup` then `/2fa/enable`; `POST /api/auth/login` returns `{ mfaRequired, mfaToken }`; `POST /api/auth/login/2fa` takes `{ mfaToken, code }` (6-digit or recovery code); approvals need a fresh `code`. If someone loses their phone and recovery codes: `npm run reset-2fa -- email`.
- **Audit log:** sign-ups, logins, failed attempts, access requests and decisions are recorded.
- Keep `.env` out of GitHub, and serve the API over HTTPS only.
