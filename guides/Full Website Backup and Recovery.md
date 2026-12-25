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
stored outside the checkout in Dropbox, in the customer folder
**Account 42 → WENDE MALIANI → Website Recovery → Backup Recovery Key**.
The customer folder is under **Chris Muha → BUSINESS → 6. CUSTOMER FILES →
BUSINESS BILLING → CUSTOMER ACCOUNTS → PROFIT PULSE → businesses →
Muha Computer Repair-MCR → OPEN ACCOUNTS**.
Its filename is `pine-needle-backup-recovery-private.asc`. The former local
Application Support location has been moved; it is not the current recovery path.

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

Backups live on `daily-backups`, independently of source changes on `main`.
An empty catalog in a later snapshot does not replace the earlier dated
snapshots. Retention depends on keeping that branch, its history, the repository,
and the private recovery key. The daily schedule can miss changes made between
successful runs, and a failed run does not produce a fresh completed backup.
Do not describe this as a guarantee that every change is always recoverable.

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

## Catalog recovery - December 25, 2026

The production catalog was restored from the December 24, 9:01 PM Eastern
snapshot, `20261225T020147943012Z`, in backup commit
`d932843815c81ec50a43b6bca6e645772ea6eed6`. The restored database contains
65 products, 30 collections, 27 subcollections, and the backed-up store settings.
All three existing success stories were retained. Orders, payments, booking
deposits, authorization records, and audit history were preserved.

The restore replaced 207 missing media files and verified all 481 backed-up media
files against SHA-256 checksums. Public verification found 64 distinct displayed
products; the remaining product was hidden in the backup and remains hidden.
All 224 media URLs referenced by the public catalog returned HTTP 200, and the
success-story endpoint returned all three stories.

Before restoration, a private safety snapshot of every live database collection,
the existing uploads, and `backend/.env` was saved on the production server at
`/root/pine-recovery-2026-12-25T12-05-09-754Z/`. This captures the state before
the repair, including the empty catalog, rather than replacing the dated
pre-deletion backup. Its directory is restricted to the server administrator.
It includes private customer records and configuration and must not be committed
to GitHub. `restore-result.json` records the completed restore. Copies of the
available Nginx access log and relevant application logs were subsequently
preserved under `incident-evidence/` in that directory.

### Deletion evidence and attribution limits

Database audit events place catalog removals between December 24, 9:31:54 PM and
9:41:29 PM Eastern (December 25, 02:31:54–02:41:29 UTC). The Nginx access log
contains 94 successful HTTP DELETE requests in that interval: product and
collection deletion endpoints were called with the dashboard Items page as the
reported referrer. Collection deletion also removes its subcollections. All 94
requests report the same Chrome 157 on Windows user-agent string.

These are application deletion requests, not evidence of a database reset by the
backup exporter. The production deletion routes require a verified Cloudflare
Access token. However, the catalog audit schema does not store the authenticated
identity, and the available Nginx log records Cloudflare proxy addresses rather
than the original visitor address or signed-in email. Referrers and user-agent
strings alone cannot identify a person or establish intent.

Cloudflare Access authentication logs may establish which accounts signed in.
Authentication events alone do not prove who issued a particular deletion;
attribution requires retained per-request identity logs or other corroboration.
Those Cloudflare logs were not available in the connected tools during this
investigation. No person has been identified as responsible.

### Identity recording for future catalog actions

The attribution change adds `actor.source`, the verified Cloudflare `actor.email`
and `actor.subject` when supplied, and a server-generated `requestId` to new
catalog audit events. Authentication must supply an email or subject identity.
The same identity and request reference follow related media cleanup and cascading
catalog actions, including asynchronous work. The audit is saved before the
action, so unavailable audit storage prevents the audited mutation. Failed actions
retain their identity and failed status.

Local development is labelled explicitly. Historical events and internal callers
without a request context remain unattributed; no identity is inferred for them.
This identifies the authenticated account rather than proving which person used
it. It cannot retrospectively identify the December 24 deletion requests.

Only allowlisted verified identity fields are saved. Tokens, cookies, request
bodies, and unrelated token claims are excluded. The readable backup exporter
uses an inclusion projection that excludes actor and request-reference fields.
The encrypted full database backup preserves these fields for private recovery
and investigation. This behavior takes effect after deployment of the updated
backend; preparing source changes alone does not enable it on production.
