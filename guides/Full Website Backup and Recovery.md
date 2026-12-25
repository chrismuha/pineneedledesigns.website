# Full website backup and recovery

The daily GitHub backup uses the existing `daily-backups` branch and
`backups/pineneedledesigns.website/` folder. Its readable catalog and media files
remain in place. Complete database and private recovery settings are stored only
as encrypted OpenPGP snapshots under `encrypted-full-snapshots/`.

## Coverage

- Every application collection in the active `pineneedledesigns` database,
  including orders, payments, booking deposits, catalog, authorization, counters,
  settings, audit events, push subscriptions, binary images, and empty collections.
- BSON types and identifiers, collection options, and indexes. One read-only
  snapshot transaction supplies the database records.
- The server's `backend/.env`, effective PM2 application environment, Nginx
  configuration, deployed Git revision, and uncommitted application-source patch.
- All uploaded files through the existing retained media mirror. The encrypted
  archive contains their expected sizes and SHA-256 checksums; each backup checks
  those bytes before reporting success.

The job does not initiate payments, send order notifications, change inventory,
restart the website, create databases, or install another server-side schedule.
Database snapshot time and file/configuration capture times are distinct. A
successful backup is not a claim of an atomic full-server image or a guarantee
that previously missing media can be recovered. Payment-provider accounts,
external email history, Cloudflare account access, and machine-specific SSH keys
must be recovered through their own account recovery procedures.

## Recovery key

Only `scripts/backup-recovery-public.asc` belongs in GitHub. The private key is
stored outside the checkout on the configured recovery Mac, under
`~/Library/Application Support/Codex/Pine Needle Designs/Backup Recovery Key/`.
Its filename is `pine-needle-backup-recovery-private.asc`.

Keep an additional copy of that private key in a trusted password manager or
another independently protected location. Losing the only key makes the encrypted
database/configuration backups unreadable. Never put the private key in GitHub,
an issue, an Actions log, the public backup folder, or a website upload. Key
replacement must preserve older private keys for older snapshots.

The encryption key is unrelated to the database password. Rotating the database
password does not rotate this recovery key. Only the public encryption key is
sent to production for each backup, in a temporary directory removed afterward.

## Check a backup

1. Open the **Daily Complete Website Backup** workflow in GitHub Actions.
   Its schedule remains midnight in `America/New_York`, independently of the Macs.
   GitHub may delay scheduled runs.
2. Confirm the run completed successfully and uploaded its commit to
   `daily-backups`. A local file or exported snapshot alone is not cloud delivery.
3. Check both `backup-status.json` and `full-backup-status.json`. The latter lists
   the encrypted snapshot, chunk checksums, recovery-key fingerprint, and verified
   media-file count without exposing private records.
4. Check missing-media reports. Missing originals cannot be recreated by a backup.

Completed snapshots and historical media are retained. The job never prunes older
snapshots automatically. Encrypted archives are split into 32 MiB chunks to stay
below GitHub's single-file limit. Only encrypted archive chunks, nonsensitive
status/checksum manifests, and the existing catalog/media backup are committed.

## Decrypt and verify without changing a database

Download the selected snapshot from `daily-backups`, together with its
`manifest.json` and all listed chunks. Use a machine with Python 3 and GnuPG.
The destination must be a new private directory outside every Git checkout.

```sh
python3 scripts/unpack-full-backup.py \
  --snapshot /private/path/to/encrypted-full-snapshots/SNAPSHOT \
  --private-key /private/path/to/pine-needle-backup-recovery-private.asc \
  --destination /private/path/to/recovery-review
```

This checks every encrypted chunk, verifies OpenPGP decryption integrity, and
checks the recovered BSON files against their internal checksums. Decrypted
configuration contains secrets and customer records: keep it private and remove
temporary review copies when they are no longer needed. The tool never connects
to a database or changes production.

## Restore safely

Restore to an isolated empty test database first. The exported
`restoreDatabase(client, targetDatabase, directory, BSON)` helper in
`scripts/restore-full-database.mjs` verifies all BSON bytes and counts before its
first write, restores collection options and indexes, and refuses both system
database names and the production name `pineneedledesigns`.

Use the MongoDB driver from the project backend, an explicit connection to the
isolated test server, and `recovery/database` from the decrypted directory. Compare
counts, identifiers, BSON types, binary images, collection options, and indexes.
The command previews by default. Put the isolated server URI in a private text
file outside GitHub, then explicitly authorize a test restore with `--apply`:

```sh
node scripts/restore-full-database.mjs \
  --directory /private/path/to/recovery-review/recovery/database

node scripts/restore-full-database.mjs \
  --directory /private/path/to/recovery-review/recovery/database \
  --uri-file /private/path/to/isolated-mongodb-uri \
  --target pine_recovery_review \
  --apply
```

Do not connect a test application to live Clover, email, push, or production
webhooks. Test restoration must not charge customers or replay order side effects.

Use the recovered `media-manifest.json` to select exact matching files from the
retained `site/uploads/` mirror or historical `replaced-files/` copies. Verify
checksums before copying files into a restored server. Use the recorded source
revision from GitHub, review the source patch, and restore configuration privately.
Nginx output is recovery reference material; review paths and certificates before
applying it to a different machine. Sessions may need new sign-ins.

A production recovery is a separate coordinated operation: account for new writes,
pending payment callbacks, current credentials, and inventory before selecting a
restored database. Do not blindly restore an older snapshot over live records.

## DigitalOcean distinction

No separate paid Droplet backup plan is enabled by this workflow. It retains no
new full backup archive on DigitalOcean after a run; staging is temporary.
DigitalOcean's managed MongoDB service has built-in provider-controlled backups
and recovery features. They are separate from the requested GitHub backup and are
not used as its storage destination.

## Activation

The expanded schedule takes effect only after the workflow and supporting scripts
reach GitHub `main`. Run it once and verify the uploaded backup and a private
decryption/restore check before treating setup as complete. Keep the existing
working backup until that verification succeeds.

## Local validation - December 24, 2026

A real encrypted export was decrypted with the private recovery key and restored
into an isolated local MongoDB instance. All 12 collection BSON checksums, collection
options, and indexes matched, and all 481 uploaded files matched the media mirror.
The test database and temporary decrypted records were removed afterward. This
local test does not claim GitHub activation or a completed cloud upload.
