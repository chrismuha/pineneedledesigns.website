# Pine Needle Designs Atlas copy

Status: source inspected read-only on December 22, 2026. Atlas destination creation and data copying are blocked until the user's Atlas account is connected. No destination database or completed copy is claimed.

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
