# Pine Needle Designs database, backup, and Clover recovery guide

## Current status - reviewed December 26, 2026

Reviewed against the current repository source, its full recovery guide, GitHub `main`, the latest listed backup/deployment runs, and the backup branch status manifests. This was a one-time documentation review; no production database query, payment test, restore, credential change, or new schedule was performed. Counts below describe dated observations rather than a fresh live inventory.

This current section and the recovery/Clover guidance immediately below supersede the historical December 22 investigation. Atlas is no longer the plan; its old copy instructions are retained only as history.

- Keep the website and database on DigitalOcean. Atlas is not part of the current plan.
- The active website database is `pineneedledesigns`, with 65 products, 30 collections, 27 subcollections, and 3 Success Stories documented after the December 25 recovery. These are recovery verification counts, not a December 26 database recount.
- The old application collections were removed from `admin` after verified private archival. Its MongoDB system collections remain required; system databases are not additional website databases.
- One $10 fitting deposit was restored only after its exact Clover payment ID and amount matched a successful transaction with no refunds returned. Unverified old checkout/order records were not restored.
- Use the existing GitHub `daily-backups` branch and `backups/pineneedledesigns.website/` folder. The repository is public, so complete database records and private recovery settings must be encrypted before transfer; retain and checksum-verify uploads through the existing media mirror.
- Complete daily GitHub backups are active. The first expanded run succeeded: https://github.com/chrismuha/pineneedledesigns.website/actions/runs/51706053788 . Its encrypted snapshot was downloaded from GitHub and decrypted successfully: all 12 application collections passed BSON checksum verification, and 481 media files were verified. A separate isolated local restore matched BSON data, collection options, and indexes. Temporary decrypted verification files were removed. The daily schedule remains midnight in America/New_York; GitHub may delay scheduled runs.
- The private recovery key is outside GitHub in the Dropbox customer folder **Account 42 → WENDE MALIANI → Website Recovery → Backup Recovery Key**. The former local Application Support recovery folder and its four subfolders were moved there and verified by SHA-256. Never commit the private key or share it in chat.
- Paid DigitalOcean Droplet backups remain disabled. Managed MongoDB's provider-controlled recovery features are separate from the requested GitHub backup; no new provider backup plan was enabled.
- The repository's `guides/Full Website Backup and Recovery.md` describes coverage, verification, decryption, and isolated restoration. Provider account access and payment-provider histories require their own recovery procedures.

## Latest backup and deployment check

- The latest backup run returned by GitHub during this review completed successfully: [December 25 backup run](https://github.com/chrismuha/pineneedledesigns.website/actions/runs/51784844693). Its source revision was `42a7959e3831bbc9cc66472a009ad547e1b58507`.
- The encrypted status manifest records completion at December 25, 2026, 07:27:06 AM Eastern (`2026-12-25T12:27:06.641742+00:00`) and snapshot `20261225T122706639906Z`, with 374 media files verified for that full snapshot. The retained catalog/media mirror reports 481 files, 118 referenced files, and no missing references. These counts measure different sets; 481 retained files does not mean every later full snapshot contains 481 live files.
- The latest listed [production deployment](https://github.com/chrismuha/pineneedledesigns.website/actions/runs/51784815009) completed successfully for the same revision. This confirms deployment workflow success, not a new end-to-end payment test.
- The December 24 decryption and isolated restore results above remain historical verification; this review did not repeat them for the latest snapshot.

## Catalog recovery and audit identity

The repository recovery guide documents a December 25 production restore from snapshot `20261225T020147943012Z` (December 24, 9:01 PM Eastern), in backup commit `d932843815c81ec50a43b6bca6e645772ea6eed6`.

- Restored 65 products, 30 collections, 27 subcollections, and store settings; retained all three Success Stories and preserved orders, payments, booking deposits, authorization records, and audit history.
- Replaced 207 missing media files and verified all 481 backed-up media files by SHA-256. Public checks at recovery found 64 displayed products and one intentionally hidden product; all 224 referenced public catalog media URLs returned HTTP 200.
- A private pre-repair safety snapshot and incident evidence were preserved on the production server under `/root/pine-recovery-2026-12-25T12-05-09-754Z/`. This contains sensitive data and configuration and must remain private. Its continued presence was not rechecked during this review.
- Logs document 94 successful catalog HTTP DELETE requests during December 24, 9:31:54–9:41:29 PM Eastern. This supports application deletion activity, not a database reset by the backup exporter. Available historical logs do not identify the person responsible; browser/referrer strings and Cloudflare proxy addresses cannot establish identity or intent.
- The deployed source adds verified Cloudflare email/subject identity and server-generated request IDs to new catalog audit events, including related cleanup and cascading actions. Audited mutations require audit storage to succeed first. Historical events remain unattributed. Readable public backup exports exclude these identity fields; encrypted full snapshots preserve them. Deployment success does not itself verify a particular new production audit event.

## Current recovery procedure

1. Select a trusted dated snapshot on `daily-backups`; review `backup-status.json`, `full-backup-status.json`, missing-media reports, and the snapshot manifest. Preserve historical branch content and snapshots.
2. Retrieve the private recovery key from the private customer folder described above. Keep it separate from GitHub and retain older keys if keys are ever replaced. An independently protected additional key copy is recommended; this review did not verify one exists.
3. Download the selected manifest and every listed encrypted chunk. Follow `guides/Full Website Backup and Recovery.md` and `scripts/unpack-full-backup.py` to decrypt into a new private directory outside Git checkouts. Verify chunk integrity and recovered BSON checksums.
4. Preview with `scripts/restore-full-database.mjs`, then restore only to an explicitly selected isolated test database. The tool refuses system database names and the production name `pineneedledesigns`. Verify records, BSON types, binary images, collection options, and indexes. Keep test Clover, email, push, and webhooks isolated from production.
5. Recover media from the retained mirror or historical `replaced-files/` copies using the selected snapshot's media manifest and checksums. Review recovered source revision, patch, server environment, PM2 environment, and Nginx configuration privately.
6. Treat a production recovery as a separate coordinated operation that accounts for newer orders, inventory, pending callbacks, and current credentials. Remove temporary decrypted review data afterward. Provider account access, email history, and payment-provider histories have separate recovery requirements.

The full backup includes all application collections, collection metadata/indexes, private server/runtime recovery configuration, and a checksummed media manifest. Database records use one read-only snapshot transaction; file and configuration capture times differ. It is not an atomic whole-server image. Historical snapshots are retained without automatic pruning, and changes between successful runs can still be lost.

## Current Clover guidance

The source still uses production Hosted Checkout and the callback URL `https://pineneedledesigns.store/api/payments/clover/webhook`. Preserve callback signature verification and exact transaction/session identifiers during recovery.

The same-amount fallback warning in the historical investigation still applies: `backend/src/services/cloverService.js` can choose the newest successful payment of the same amount in its recent lookup window when session matching fails. That is not unique transaction evidence. Require exact payment/session linkage before manual reconciliation; do not mark an unrelated same-amount order paid.

The HTTP 200 merchant-payment authentication result below was observed on December 22. It is not a fresh token-validity check and does not prove current checkout creation, charges, refunds, webhook delivery, or email delivery. No new Clover fault or repair was established in this review. Diagnose the specific symptom using the historical troubleshooting steps, with these date and scope limits. A database recovery alone does not require changing Clover credentials, and live financial tests require their own authorization.

## Sources checked

- Repository `guides/Full Website Backup and Recovery.md`, including December 25 catalog recovery and audit attribution notes.
- `.github/workflows/daily-backup.yml` and the current backup/restore scripts.
- `backend/src/services/cloverService.js` for the payment-lookup fallback.
- GitHub `main` revision `42a7959e3831bbc9cc66472a009ad547e1b58507`, the linked workflow runs, and both status manifests on `daily-backups`.

## Historical investigation - December 22, 2026

Everything below this heading is a historical record, including headings that say “current,” “now,” or “authorized scope.” Its database counts, names, backup gaps, access checks, and Atlas copy plan describe December 22 only. The embedded copy request does not authorize work today; do not execute it as part of reviewing this document.


Updated December 22, 2026. The production configuration was checked read-only. Atlas destination creation and data copying remain blocked until the user's Atlas account is connected. No destination database or completed copy is claimed. No credentials have been changed.

## What we currently use

- Website: https://pineneedledesigns.store, with an Express/Mongoose backend on a DigitalOcean server managed by PM2.
- Live database: DigitalOcean-managed MongoDB replica set. The current app URI selects `admin`; application data is actually stored there. Keep that live connection unchanged.
- Runtime secrets: `backend/.env` on the server and PM2's process environment. Checked database, Clover, email, session, and push settings agree between the file and running process. Secret values are intentionally absent from this document.
- Deployment configuration: GitHub repository secrets feed the existing deployment. The deployment deliberately preserves the running MongoDB URI; updating the GitHub secret alone will not necessarily change the live database or rotate its password. A future switch or rotation must explicitly coordinate the running environment, server configuration, and repository secret.
- Dashboard access: Cloudflare Access, with application authorization data in MongoDB. Atlas login is a separate identity and does not replace dashboard access.
- Payments: Clover production Hosted Checkout. The site also contains booking-deposit and optional PayPal integration; preserve their configuration and historical records during recovery.
- Current source is on GitHub `main`; the release-history changes at `af2ce0b` already had a successful deployment when checked. This guide's final relocation is a separate documentation change.

## Current backup coverage and gaps

The existing Daily Catalog and Media Backup runs at midnight in America/New_York, independently of the Macs. GitHub scheduling may be delayed. It writes to the separate `daily-backups` branch under `backups/pineneedledesigns.website/` and retains historical files rather than propagating website deletions. The latest run checked on December 22 completed successfully: https://github.com/chrismuha/pineneedledesigns.website/actions/runs/51058163503 . This records one status check, not ongoing monitoring.

It preserves products, collections, subcollections, store settings, catalog audit history, Success Story snapshots including their binary images, and uploaded media. The repository is public: keep private orders, payment/customer records, authorization data, and credentials out of this existing workflow and branch. A successful workflow is not proof of a full restore test or proof that every media reference exists; check the backup status, checksums, and missing-file report.

The optional Mac backup lives at `~/Website Backups/pineneedledesigns.website/`. Its manual refresh reads production and preserves earlier files; no new Mac schedule is being installed. The catalog restore tool can preview catalog/media recovery, but does not restore orders/payments or roll back the whole database.

For the requested Atlas copy, preserve all 12 application collections, collection metadata and indexes, plus a separate verified backup of external uploaded media. Keep full exports private. Provider-managed backup retention and point-in-time restore have not been verified; do not assume they are enabled. A later backup policy should specify retention, a trusted recovery point, an independent protected location, and a restore drill. No new backup automation is authorized or added here.

## Which passwords or secrets need changing

For a copy only, none of the existing production passwords needs changing. Create a separate Atlas database user and strong unique password. Keep the source credential working so service continues. Do not copy the DigitalOcean database password into Atlas.

| Credential or setting | What it does | When and how to change it |
| --- | --- | --- |
| Atlas account login and MFA | Manages the Atlas account | Use your own account; keep it separate from database users. A copied database does not copy account access. |
| New Atlas database user/password | Authenticates the destination client | Create for this project and store privately. Use only for the copy; do not replace production `MONGODB_URI`. |
| DigitalOcean database user/password and `MONGODB_URI` | Connects the live app to MongoDB | Leave unchanged for copying. If exposed or intentionally rotated, provision/test a replacement first, coordinate PM2, `backend/.env`, and GitHub, then revoke the old credential after successful verification. Account for the deployment's running-URI preservation. |
| `CLOVER_ACCESS_TOKEN` | Hosted Checkout private API token | A merchant-dashboard login password is not a substitute. Rotate only if exposed/revoked/invalid or under an agreed rotation plan; update the server/runtime and GitHub together. |
| `CLOVER_WEBHOOK_SECRET` | Verifies Clover payment callbacks | Keep matched to the signing secret in Clover's Hosted Checkout settings. Coordinate both ends during any rotation so paid callbacks are not lost. |
| `CLOVER_MERCHANT_ID` | Identifies the business in Clover | Not a password. Keep the same business/merchant unless explicitly migrating the merchant account. |
| `SESSION_SECRET` | Protects app sessions | A database copy does not require rotation. Rotation can invalidate active sessions; coordinate if compromised. |
| `RESEND_API_KEY`, optional PayPal secrets, SSH key | Email, optional payments, server access | Preserve securely outside database exports. Rotate affected credentials if compromised, updating all dependent systems. |
| `VAPID_PRIVATE_KEY` and paired public key | Push subscriptions | Preserve for continuity. Rotation may require subscription renewal; do not rotate as part of copying. |
| Cloudflare, GitHub, DigitalOcean and Clover account access | Administration | Maintain MFA and trusted recovery access. If an account is compromised, secure it and revoke affected sessions/tokens before trusting a restored app. |

No actual passwords, tokens, private keys, customer details, or connection strings containing secrets belong in this guide. Use a password manager/private secret store.

## Clover: current result and repair path

### Verified now

The live environment is `production`. Merchant ID, access token, and webhook secret are present and match the running PM2 process. A read-only request to the production merchant payments endpoint returned HTTP 200. The optional `CLOVER_PAGE_CONFIG_UUID` is unset in both the file and runtime; absence alone does not establish a fault. GitHub contains the Clover secret names used by the deployment, but stored GitHub secret values cannot be read back for comparison.

This confirms payment-list authentication, not successful creation, charging, refunding, webhook delivery, or customer email. No checkout, payment, refund, credential change, or merchant-setting change was performed.

### What must stay connected

The backend creates Hosted Checkout sessions with the merchant's Ecommerce API private token, then receives callbacks at:

```text
https://pineneedledesigns.store/api/payments/clover/webhook
```

The production app base URL remains `https://pineneedledesigns.store`. Configure the webhook in the correct production merchant's Hosted Checkout settings and match its signing secret to `CLOVER_WEBHOOK_SECRET`. Preserve the raw callback body for the existing verification code. Verify signatures; never disable verification to make a failed callback pass.

The app links callbacks to local `payments`, `orders`, and `bookingdeposits` by stored checkout/session identifiers. A database copy must preserve these identifiers, ObjectIds, references, counters, amounts, and state. The copied database must not run a second live checkout app, send customer emails, or receive the production webhook.

### Diagnose the actual symptom before changing anything

1. Checkout does not open or reports authentication failure: confirm the production environment, matching merchant, correct Hosted Checkout private token, and merchant permissions/product enablement. Compare runtime configuration with the server file and deployment secrets without exposing values. The current HTTP 200 result means a blanket claim that the live token is invalid would be unsupported; a checkout-specific failure still needs its own evidence.
2. Customer paid but the site says pending: find the exact Clover transaction and checkout session; inspect its callback delivery/status and matching local record. Check webhook URL, signature configuration, route reachability, and merchant/environment. Clover documents no direct Hosted Checkout session-status GET endpoint. The existing code uses callbacks and a merchant-payment lookup fallback; diagnose through those supported paths.
3. Payment lookup fallback: current code can fall back to the newest successful payment with the same amount in a recent time window. That is not a unique identity match. Before manual reconciliation or a future code change, require exact session/transaction linkage; do not mark an unrelated same-amount order paid.
4. Payment succeeds but email is missing: check Resend delivery and mail configuration separately. Do not charge the customer again to retry an email.
5. Refund or order-reference changes fail: verify the stored payment/order identifier and permissions for the specific API involved. Successful payment listing does not prove refund or order-update permission. Do not issue a duplicate refund or live charge as a diagnostic test.
6. Verification after an authorized repair: use isolated sandbox credentials/data first. A live financial test needs separate authorization for its amount and transaction. Confirm one payment, one correct order, one inventory change, callback handling, and expected notifications; verify retries do not duplicate these outcomes.

There is no confirmed Clover failure or completed Clover repair in this task. The guide records a diagnostic path, not a claim that changing the database or password fixes payments.

### When a future database switch is approved

A copy alone needs no Clover merchant, token, or webhook change. A real cutover must synchronize recent orders/payments and pending sessions, preserve identifiers/counters, stop simultaneous live writers, and direct the single production backend and webhook to the chosen database together. Handle callbacks arriving during the transition. Do not blindly switch back after accepting writes: reconcile those new transactions first to avoid losing orders or repeating charges. Keep customer login/session and external media requirements in the recovery plan.

## Authorized scope

Create a separate copy in the user's Atlas account. Preserve the production connection, running service, source records, credentials, and existing workflows. Do not add GitHub Actions, schedules, automatic synchronization, or failover. A one-time copy will age as the live database changes.

## Source inventory

The source is DigitalOcean MongoDB, using a replica set. The application's current connection selects the `admin` database; do not assume its records are in `pineneedledesigns` when exporting. This observation is not authorization to move or rename the live database.

Accessible application collection counts at inspection:

| Collection | Records | Indexes |
| --- | ---: | ---: |
| authorizedusers | 4 | 2 |
| bookingdeposits | 8 | 3 |
| catalogauditevents | 9 | 1 |
| collections | 30 | 3 |
| ordercounters | 1 | 1 |
| orders | 1 | 6 |
| payments | 13 | 5 |
| products | 65 | 5 |
| pushsubscriptions | 5 | 2 |
| storesettings | 1 | 2 |
| subcollections | 27 | 4 |
| successstories | 3 | 1 |

Observed total: 167 application records and 35 indexes. These sequential inventory counts are not a completed consistent snapshot. Collection data size reported approximately 1.02 MiB; filesystem uploads are additional.

Exclude provider-owned `system.*` collections and provider administration credentials. Preserve `authorizedusers`, which is application data, even though the current application does not define a corresponding model.

## Data required

- Copy all application collections, retaining BSON types, identifiers, dates, binary data, index definitions, and applicable collection options. Do not use manual JSON copy-and-paste: it can change types and omit metadata.
- Preserve binary cover photos and additional photos in `successstories`. Catalog product photos and videos also exist outside MongoDB under `backend/uploads/`; retain and verify a separate media backup for disaster recovery.
- The current catalog/media backup does not contain all order, payment, authorization, and other database collections. It is not a full database restore source.
- Database records do not replace the separately configured payment-provider, email, Cloudflare, session, and push credentials. Do not place these secrets in this plan, Git, or chat. Their existing production configuration stays unchanged.

## Connection and passwords

Atlas account sign-in manages the Atlas service. A separate database user and password authenticate clients to the destination database. Use new credentials limited to this project; do not reuse the DigitalOcean password or the Atlas account password.

An illustrative destination URI is:

```text
mongodb+srv://<database-user>:<URI-encoded-password>@<atlas-host>/pineneedledesigns?retryWrites=true&w=majority&authSource=admin
```

Use the exact URI provided for the new Atlas cluster and the selected destination database name. Keep it in a private secret store. For this copy task, do not replace production `MONGODB_URI`, change deployment secrets, or point the running app at Atlas. Copying application authorization records does not copy Atlas database-user accounts, Cloudflare account access, or payment-provider credentials.

## Completion procedure after access is available

1. Confirm the connected Atlas organization belongs to the user. Create an isolated project and suitable destination without assuming permission for a paid subscription. Review any capacity or backup limitations before committing to a paid tier.
2. Establish destination database credentials and narrowly scoped network access. Keep the destination isolated from the live app.
3. Select a source-supported consistent export/snapshot method and compatible restore process. Source writes continue; a sequence of collection reads alone is not a single point-in-time backup. Check managed-service permissions and MongoDB/tool compatibility before choosing an oplog-based method. Do not pause writes, change roles, or alter source configuration as part of this copy-only request.
4. Copy application collections and metadata to the fresh destination, retaining BSON types and remapping only the destination database namespace if necessary. Do not restore DigitalOcean system users or roles.
5. Verify destination records against the actual export, including identifiers, binary images, counts, collection options, and indexes. Verify retained external media bytes separately. Record the snapshot time and any consistency limits.
6. Leave all production connections and workflows untouched. Report the destination, copied collections, verification results, and any unresolved limitations.

## Recovery expectations

This is an independent snapshot, not an automatically synchronized standby or a complete defense against an account compromise. Later live orders or edits will not appear in it. If compromise occurs, first establish that the application, credentials, and recovery data are trustworthy; a connection-string switch alone does not contain an intrusion. Future failover must account for new writes and payment/webhook behavior before serving customers from another database.

## References

- [Atlas connection requirements](https://www.mongodb.com/docs/atlas/connect-to-database-deployment/)
- [Atlas database users](https://www.mongodb.com/docs/atlas/tutorial/create-mongodb-user-for-cluster/)
- [MongoDB dump behavior and consistency](https://www.mongodb.com/docs/database-tools/mongodump/)
- [MongoDB restore examples](https://www.mongodb.com/docs/database-tools/mongorestore/mongorestore-examples/)


## Clover references

- [Create a Hosted Checkout session](https://docs.clover.com/dev/docs/creating-a-hosted-checkout-session)
- [Configure Hosted Checkout webhooks](https://docs.clover.com/dev/docs/ecomm-hosted-checkout-webhook)
- [Ecommerce FAQs and session-status limitations](https://docs.clover.com/dev/docs/ecommerce-faqs)
