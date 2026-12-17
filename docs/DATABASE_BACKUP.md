# Eventify Database Backup & Recovery

Eventify uses Neon PostgreSQL. This guide is operational and **non-destructive**.

## Safety rules
- Never reset production DB.
- Never run seed scripts against production.
- Never apply migrations without a backup/restore point.
- Never regenerate secrets as part of DB recovery.
- Preserve users, events, registrations, payments, tickets, attendance.

## Pre-migration backup (required)

1. In Neon console, confirm the production project/branch.
2. Create a backup/restore point (or ensure PITR window is available).
3. Record current Alembic revision:
   ```bash
   cd backend
   python -m alembic current
   ```
4. Apply migration in controlled window:
   ```bash
   cd backend
   python -m alembic upgrade head
   ```
5. Verify:
   ```bash
   python -m alembic current
   python -m alembic heads
   curl -sS https://<backend>/api/v1/health/ready
   ```

## Logical backup (optional/manual)

Use only with approved credentials and secure storage:

```bash
pg_dump --format=custom --no-owner --no-privileges "$DATABASE_URL" -f eventify-backup.dump
```

Restore to a **new/staging** database (not production overwrite):

```bash
pg_restore --no-owner --no-privileges --dbname "$STAGING_DATABASE_URL" eventify-backup.dump
```

## Recovery options

### Preferred: Neon point-in-time restore/branch restore
- Restore to a new Neon branch/database first.
- Validate data and app behavior.
- Switch application `DATABASE_URL` only after validation.

### If migration fails
- Stop rollout.
- Do not run destructive downgrade blindly.
- Restore Neon backup/PITR to a safe point or new branch.
- Reproduce migration on restored copy, fix migration, then retry.

## Data integrity checks after restore/migration

```sql
SELECT COUNT(*) FROM users;
SELECT COUNT(*) FROM events;
SELECT COUNT(*) FROM registrations;
SELECT COUNT(*) FROM tickets;
SELECT COUNT(*) FROM ticket_checkins;
```

Also verify:
- admin/organizer/attendee login
- recent registrations/tickets visible
- QR check-in history present
- Alembic head matches expected revision

## Seed script safety
`backend/scripts/seed_demo_data.py` is for local/dev only. It is dry-run by default and refuses remote DB writes unless explicitly overridden. Do not run with `--execute` on production Neon.
