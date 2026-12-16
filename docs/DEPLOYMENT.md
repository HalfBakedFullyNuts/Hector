# Deployment Guide

This guide deploys Hector on one Linux server (VPS) with Docker and Caddy.
Caddy gives automatic HTTPS. One container serves the API, the React app, and
dog photos.

## What you need

- [ ] A Linux server (VPS) with at least 2 GB RAM.
- [ ] Docker and the Docker Compose plugin installed on the server.
- [ ] A domain name, for example `hector.example.com`.
- [ ] DNS record: point the domain A record to your server IP address.
- [ ] Ports 80 and 443 open in the server firewall.

## Steps

### 1. Prepare the server

- [ ] Install Docker: <https://docs.docker.com/engine/install/>
- [ ] Check: `docker run hello-world` prints a success message.
- [ ] Create a deploy user. Do not work as root.

### 2. Get the code

```bash
git clone <your-repo-url> hector
cd hector
```

### 3. Create the `.env.prod` file

```bash
cp .env.example .env.prod
nano .env.prod
```

Set these values:

```env
# Environment
HECTOR_ENVIRONMENT=production
HECTOR_LOG_LEVEL=INFO
HECTOR_PORT=8000

# Database
# POSTGRES_PASSWORD is used by the db container and the app connection string.
POSTGRES_PASSWORD=<hex-password-from-openssl-rand-hex-24>

# JWT secret. Generate one with: openssl rand -hex 32
HECTOR_JWT_SECRET_KEY=<64-hex-chars-from-openssl>

# CORS: same-origin deployment, so an empty list is enough.
HECTOR_CORS_ALLOWED_ORIGINS=[]
HECTOR_CORS_ALLOW_CREDENTIALS=true

# Email: leave HECTOR_SMTP_HOST empty for log mode (emails go to the
# email_log table only). For real email, set your SMTP provider values.
HECTOR_SMTP_HOST=smtp.example.com
HECTOR_SMTP_PORT=587
HECTOR_SMTP_USER=mailer
HECTOR_SMTP_PASSWORD=<smtp-password>
HECTOR_SMTP_FROM=no-reply@hector.example.com

# Media
HECTOR_MEDIA_DIR=/app/media
HECTOR_FRONTEND_DIST_DIR=/app/frontend_dist
```

Generate the JWT secret on the server:

```bash
openssl rand -hex 32
```

Generate the database password the same way:

```bash
openssl rand -hex 24
```

Notes:
- Keep `.env.prod` private. Do not commit it.
- The database URL is built by `docker-compose.prod.yml` from
  `POSTGRES_PASSWORD`. You do not need to set `HECTOR_DATABASE_URL`.
- Use a hex password for `POSTGRES_PASSWORD` (from `openssl rand -hex 24`).
  It goes into a connection URL as-is, so characters such as `@`, `:`, `/`,
  `%`, or `#` can break the connection string.
- The app trusts `X-Forwarded-*` headers only from private network addresses
  (the Caddy container). To change this, set `HECTOR_FORWARDED_ALLOW_IPS` in
  `.env.prod`, for example `HECTOR_FORWARDED_ALLOW_IPS=172.18.0.0/16`.

### 4. Configure Caddy

```bash
cp Caddyfile.example Caddyfile
nano Caddyfile
```

- [ ] Replace `hector.example.com` with your domain.
- [ ] Save the file.

Caddy requests a TLS certificate on first start and renews it automatically.

### 5. Start the stack

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```

- [ ] Check all services run: `docker compose -f docker-compose.prod.yml ps`
- [ ] Open `https://hector.example.com/health` in a browser. It must show
      `"status": "ok"`.

The container runs database migrations (`alembic upgrade head`) on every start.
So the schema is always current after an upgrade.

### 6. Create the first admin

Self-registration of admins is blocked. Create the first admin account with the
CLI:

```bash
docker compose -f docker-compose.prod.yml exec app \
  python -m hector.cli create-admin --email admin@example.com --password 'Str0ngPass!'
```

- [ ] Change the password after the first login.
- [ ] Log in at `https://hector.example.com` and check the admin area.

### 7. Set up email (transactional SMTP)

Real launch needs real email (password resets, notifications).

- [ ] Register with an email provider (for example: Postmark, Mailgun, Brevo).
- [ ] Set `HECTOR_SMTP_HOST`, `HECTOR_SMTP_PORT`, `HECTOR_SMTP_USER`,
      `HECTOR_SMTP_PASSWORD`, `HECTOR_SMTP_FROM` in `.env.prod`.
- [ ] Restart: `docker compose -f docker-compose.prod.yml --env-file .env.prod up -d`
- [ ] Test: start a password reset for a test account. Check the inbox.
- [ ] See also the SPF/DKIM/DMARC steps in `docs/CLINIC_LAUNCH_CHECKLIST.md`.

Without SMTP, emails go only to the `email_log` table. This mode is for tests.

## Backups

### Database backup (daily)

```bash
docker compose -f docker-compose.prod.yml exec -T db \
  pg_dump -U hector hector > backup_$(date +%F).sql
```

Copy the file off the server (for example with `scp` or restic). Keep at least
7 daily and 4 weekly copies.

Restore:

```bash
cat backup_2026-12-12.sql | docker compose -f docker-compose.prod.yml exec -T db \
  psql -U hector hector
```

Warning: a restore overwrites the current data. Test a restore before launch.

### Media backup (dog photos)

```bash
docker run --rm -v hector_hector_media:/data -v $(pwd):/backup alpine \
  tar czf /backup/media_$(date +%F).tar.gz -C /data .
```

The volume name is `hector_hector_media` when the project folder is `hector`.
Check the exact name with `docker volume ls`.

Restore:

```bash
docker run --rm -v hector_hector_media:/data -v $(pwd):/backup alpine \
  tar xzf /backup/media_2026-12-12.tar.gz -C /data
```

## Upgrades

1. Back up the database (see above).
2. Pull the new code: `git pull`
3. Rebuild and restart:

```bash
docker compose -f docker-compose.prod.yml --env-file .env.prod up -d --build
```

The container applies new migrations on start. If a migration fails, the
container stops. Check the logs:

```bash
docker compose -f docker-compose.prod.yml logs -f app
```

## Useful commands

| Task | Command |
|------|---------|
| Show service status | `docker compose -f docker-compose.prod.yml ps` |
| Show app logs | `docker compose -f docker-compose.prod.yml logs -f app` |
| Restart app only | `docker compose -f docker-compose.prod.yml restart app` |
| Stop everything | `docker compose -f docker-compose.prod.yml down` |
| Open a shell in the app | `docker compose -f docker-compose.prod.yml exec app bash` |

## Troubleshooting

- **App does not start:** check `logs app`. A common cause is a wrong
  `HECTOR_DATABASE_URL` or a failed migration.
- **HTTPS certificate error:** check that the domain points to the server IP
  and that ports 80 and 443 are open. See `logs caddy`.
- **Emails do not arrive:** check the `email_log` table and your SMTP settings.
  Check the spam folder of the recipient.
