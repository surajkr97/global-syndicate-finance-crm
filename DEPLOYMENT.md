# Deployment

GSF runs as its own Docker Compose project (`gsf`) from `deploy/gsf/`: postgres, redis, api (FastAPI), web (Next.js). Web and api publish only on `${GSF_BIND}` (ports 3100 and 3101). A reverse proxy in front terminates TLS: the ERP VM's Caddy while GSF shares that VM, or the bundled `caddy` service (profile `standalone`) on a VM of its own.

Deploys never run migrations, and `.env` values are never edited for you.

## Layout on the server

```
/opt/gsf/gsf.env             secrets and settings (chmod 600, from deploy/gsf/gsf.env.example)
/opt/gsf/releases/<sha>/     one git archive per deploy, last 3 kept
/opt/gsf/current             symlink to the live release (DEPLOYED_COMMIT inside)
```

`gsf.env` is read twice: compose takes it as `--env-file` (for `POSTGRES_PASSWORD`, `GSF_BIND`) and the api container takes it via `GSF_ENV_FILE`. Keep `GSF_ENV_FILE=/opt/gsf/gsf.env` in it.

Shorthand used below:

```bash
dc() { docker compose -p gsf -f /opt/gsf/current/deploy/gsf/docker-compose.yml --env-file /opt/gsf/gsf.env "$@"; }
```

## First install on the shared ERP VM

1. The ERP's Caddy must load extra sites from `/opt/edge/caddy-sites` (ERP repo, `CADDY_SITES_DIR`). Once per VM: `sudo mkdir -p /opt/edge/caddy-sites`, set `CADDY_SITES_DIR=/opt/edge/caddy-sites` in the ERP's `infrastructure/.env.prod`, and recreate only its Caddy (`up -d --no-deps --no-build caddy`, a few seconds of ERP downtime).
   Then `sudo mkdir -p /opt/gsf/releases /var/backups/gsf && sudo chown -R $USER /opt/gsf /var/backups/gsf`
2. Copy `deploy/gsf/gsf.env.example` to `/opt/gsf/gsf.env`, `chmod 600`, fill every value (the file lists the commands for `SECRET_KEY` and `CHAT_ENCRYPTION_KEY`). Keep `GSF_BIND=172.17.0.1`.
3. From your machine: `deploy/gsf/ship.sh <ssh-target>`. On a fresh database it builds the images, then stops with "nothing was restarted" because the schema is empty. That is expected.
4. On the server:
   ```bash
   dc up -d --wait postgres redis
   dc run --rm api alembic upgrade head
   dc run --rm api python scripts/bootstrap_company.py --name "Global Syndicate Finance" --code GSF --admin-email <email> --admin-name "<name>"
   dc up -d --wait
   ```
   The admin password is printed once unless `--admin-password` is given.
5. `sudo cp /opt/gsf/current/deploy/gsf/gsf.caddy /opt/edge/caddy-sites/gsf.caddy && docker exec perioxia-caddy-1 caddy reload --config /etc/caddy/Caddyfile`
6. DNS: A record `gsf.perioxia.com` to the VM's public IP.

## Routine deploy

```bash
deploy/gsf/ship.sh <ssh-target> [git-ref]
```

Refuses a dirty worktree. It archives the ref to `/opt/gsf/releases/<sha>`, builds the images, runs `backup.sh` (skipped on an empty database; a failed backup stops the deploy), and compares `alembic current` with `alembic heads`. If the database is behind it stops before restarting anything and prints the migrate command. Otherwise it runs `up -d --wait`, then points `current` at the new release (on a first install `current` is created right after the build, so the commands below work). Last, it trims the Docker build cache to the 10 GiB used most recently (`docker builder prune -af --max-used-space 10GB`); the cache is shared with the other projects on the host, and recent layers stay, so routine builds keep their speed.

## Migrations

Migrations must work with the old code still running (add columns or tables; drop or rename in a later release). `ship.sh` has just taken a backup when it stops here, so:

```bash
dc run --rm api alembic upgrade head
```

and run `ship.sh` again to restart on the new code.

## Backups

`deploy/gsf/backup.sh` writes `/var/backups/gsf/<UTC timestamp>/{gsf.dump,files.tar.gz}` (verified with `pg_restore --list`), uploads both to Azure Blob `https://gsfcrmbackups.blob.core.windows.net/backups/<timestamp>/` using the VM's managed identity, checks the uploaded sizes, and removes local folders older than 14 days. It runs nightly from cron and before every deploy, so both kinds of backup sit in the same folder and expire the same way. `files.tar.gz` holds the whole uploads volume, including `uploads/recordings`: the call recordings that the `recordings` job copies from Twilio every 10 minutes, so they outlive the Twilio account. Override with `BACKUP_DIR`, `BACKUP_ACCOUNT`, `BACKUP_CONTAINER`; `BACKUP_UPLOAD=0` skips the upload.

The storage account `gsfcrmbackups` is in resource group `gsf-crm-rg` (Central India). Shared keys are off, so only Entra ID access works, and a lifecycle rule deletes blobs after 30 days. The VM's managed identity needs "Storage Blob Data Contributor" on container `backups`.

Cron (user in the docker group, run from `/opt/gsf/current`):

```
45 22 * * * /opt/gsf/current/deploy/gsf/backup.sh >> /var/backups/gsf/backup.log 2>&1
```

## Restore

```bash
/opt/gsf/current/deploy/gsf/restore.sh /var/backups/gsf/<timestamp> --yes
```

Stops api and web, drops and recreates the `gsf` database from `gsf.dump`, replaces the uploads and chat files, and starts api and web again. To fetch a backup that is only in Azure, download both files from the container into a folder first (`az storage blob download-batch --auth-mode login ...`).

## Logs and status

```bash
dc ps
dc logs -f --tail 200 api
cat /opt/gsf/current/DEPLOYED_COMMIT
```

## Scheduled jobs

The `jobs` service runs `python -m app.jobs loop` from the same image as `api`. It runs every active company's webhook retries every 5 minutes, the pull from sales reps' connected Hostinger mailboxes every 10 minutes, reminders and scheduled reports every 15 minutes, and score recompute and prediction training daily at 21:00 UTC (02:30 IST). On start it runs the four frequent jobs once, not the daily ones. The mailbox pull needs outbound access to imap.hostinger.com:993; sending needs smtp.hostinger.com:465.

```bash
dc logs -f --tail 200 jobs
dc run --rm jobs python -m app.jobs <reminders|reports|webhooks|mailboxes|recordings|scoring|predictions|all>
```

A one-shot run exits non-zero if any company's job failed; the failure and traceback are in its output.

## Moving GSF to its own VM

1. New VM with Docker and Compose; `sudo mkdir -p /opt/gsf/releases && sudo chown -R $USER /opt/gsf`.
2. Copy `/opt/gsf/gsf.env` over; set `GSF_BIND=127.0.0.1`, `GSF_DOMAIN=gsf.perioxia.com`, `TLS_MODE=acme`.
3. `deploy/gsf/ship.sh <new-ssh-target>` (stops at the migration check; fine).
4. Grant the new VM's managed identity "Storage Blob Data Contributor" on container `backups` of account `gsfcrmbackups`.
5. Restore the latest backup: `dc up -d --wait postgres redis`, then `restore.sh <backup folder> --yes` (it also starts api, web and jobs).
6. `dc --profile standalone up -d` (ports 80 and 443 must be free).
7. Move the DNS A record to the new VM, then check login and chat.
8. On the old VM: remove `/opt/edge/caddy-sites/gsf.caddy` and reload the ERP Caddy. After a week, `dc down` there (add `-v` only once you no longer need the data).
