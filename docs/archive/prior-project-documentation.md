# Pine Needle Designs

A Vue.js e-commerce website for Pine Needle Designs featuring a shopping cart with session persistence.

## Features

- **Product Collections**: Browse various jewelry and fashion collections
- **Shopping Cart**: Add items, update quantities, remove items
- **Auto-Open Cart**: Cart sidebar opens automatically when adding items
- **Session Persistence**: Cart data persists across browser sessions using backend API
- **Responsive Design**: Mobile-friendly interface with Bootstrap styling

## Tech Stack

- **Frontend**: Vue 3 + Vite + Pinia + Vue Router
- **Backend**: Node.js + Express + express-session
- **Styling**: Bootstrap + Custom CSS

## Getting Started

### Prerequisites

- Node.js 22.12 or later
- npm
- MongoDB Community on your PATH (`mongod`), an existing local MongoDB
  instance on port 27017, or a development `MONGODB_URI`. On macOS, install
  the server with `brew install mongodb/brew/mongodb-community@8.0 --without-mongodb-database-tools --without-mongosh`.
- Google Chrome for the automatic macOS preview

### Installation

1. Clone the repository
2. Install dependencies:
   ```bash
   npm install
   ```

### Running Tests

Run `npm test` for the full suite. The Success Stories database integration test
uses `mongod` from your PATH automatically. If MongoDB is installed elsewhere,
set `TEST_MONGOD` to its executable path. Install it on macOS with
`brew tap mongodb/brew`, then the MongoDB Community install command above.

The integration test starts its own MongoDB process on a temporary localhost
port, stores its database in the system temporary directory, and removes that
database after stopping the process. It does not use the application's database,
`MONGODB_URI`, or a persistent MongoDB service. If `mongod` is missing, the test
reports the installation requirement; an explicitly configured executable that
cannot run fails the test.

### Running the Application

#### Development Mode (Full Stack)

Start the full development stack:

```bash
npm run dev
```

The command starts local MongoDB when needed, waits for the API on port 3001,
then opens `http://127.0.0.1:5203/` in Google Chrome on macOS. A MongoDB process
started by the command keeps its data in `~/Library/Application Support/Pine Needle Designs/mongodb`
on macOS. Ctrl+C stops the development stack. Use `BROWSER=none npm run dev`
to skip opening a browser. `npm run dev:full` is an alias.

With the default local MongoDB, the Chrome storefront preview reads the live
catalog, collections, prices, availability, uploaded media, and shipping
settings from the same public endpoints as the production site. The development
backend handles the cart, checkout, dashboard, and database writes. Use
`npm run dev:local` when previewing local catalog edits or testing checkout with
development data. An explicit development `MONGODB_URI` selects local catalog
reads by default. Set `VITE_LIVE_STOREFRONT=true` to enable live storefront reads
with that setup.

#### Individual Services

**Backend Only:**
```bash
npm run server
```
Server runs on `http://localhost:3001`

**Frontend Only:**
```bash
npm run dev:vite
```
When started from the repository root, the dev server runs on `http://localhost:5203`.
When started directly from the `frontend` workspace, it also defaults to `http://localhost:5203`.

#### Production Build

```bash
npm run build
npm run preview
```

`npm run build` writes disposable verification output outside Dropbox in the system temporary directory.
Production deployment builds from source on the DigitalOcean server with `npm run build:release`,
which overlays the completed build into the server’s `docs/` directory. Generated `docs/`
files are ignored by Git; edit Vue source and `frontend/public/` assets instead.
You can run `npm run build:release` locally when you need a local production copy,
but its generated files are not committed. Deployment preserves the currently served
files while preparing the next build. This does not change uploads or the independent
local/GitHub catalog and media backups.

### Production Catalog

On Dashboard Home, open **Success Stories • Add photos and edit stories**. Choose an existing story under **Add to Success Story**, or leave **Create a new story** selected. Choose one JPEG, PNG or WebP file up to 12 MB, check the preview and select **Save**. Title, story text and the screen-reader photo description are optional; blank fields stay blank on the homepage. Adding a description is helpful for screen readers. Use the same **Save** button for text-only edits or to save text together with an added or replacement photo. After a successful save, the homepage opens at the saved photo with the slideshow paused and a success notification stays visible. Failed uploads show an error notification and keep your work in the editor. Return to Dashboard Home to add another photo. The original cover stays first when you add photos. The form reports unsupported, oversized or unreadable photos. Export HEIC photos as JPEG before selecting them; wait for the preview before publishing.

To edit an existing story, select it, change the title or description and choose **Save**. To swap a photo, choose **Replace** beneath it, select the new photo, check the preview, optionally enter its description and choose **Save**. **Cancel replacement** keeps the original.

Choose **Delete** beneath a photo and confirm **Delete photo** to remove it. Removing the cover promotes the next photo. Removing the last photo hides the story from the homepage. Its text stays in the dashboard. Select the hidden story and publish a photo to show it again.

The homepage's Previous and Next arrows keep matching green backgrounds and white
chevrons when navigating or hovering. Hover feedback uses a shadow instead of
reversing one arrow's colors, and keyboard focus remains clearly outlined.

Homepage Success Stories live in the dedicated MongoDB collection
`successstories`. Each record holds its caption, alt text, and WebP photo bytes.
The server imports the original Halloween story once when it starts against a
database without that record. The carousel serves published records from the
API. The daily backup writes each Success Stories snapshot, including the image
bytes in MongoDB Extended JSON, under `success-story-snapshots/`.
The live storefront preview uses the production Success Stories API when it is
available. Until then, it reads the development MongoDB collection.

MongoDB is the source of truth for collections, products, and their managed media URLs. Manage
catalog records and product media through the dashboard. New uploads use the product
name and unused numbered filenames; adding media keeps an existing canonical slug.
Click the grayed-out Sold control or its information icon for an explanation; the
dialog supports keyboard access, Escape, and a Got it button. Sold status is automatic and read-only: quantity zero means sold; a positive quantity
means available. Sales, inventory returns, restocking, and order-edit rollback update
quantity and stock status together. A payment-only refund does not return inventory;
use Cancel Order & Refund when the items should be returned to stock. Uploaded media files live in the ignored
`backend/uploads` directory on the application server and are served from `/uploads`; catalog media
is not committed to the repository.

### Complete daily backups in the existing GitHub backup folder

The daily backup workflow combines the retained catalog/media mirror with encrypted
full database and recovery-configuration snapshots, all under
`backups/pineneedledesigns.website/` on the existing `daily-backups` branch.
The repository is public: full database records and private settings are encrypted
on the production server before transfer. Only the public recovery key is committed.
The private recovery key must be kept outside GitHub and is required for recovery.

Each encrypted snapshot captures every non-system collection in the active
`pineneedledesigns` database using one snapshot transaction, preserving BSON types,
collection options, indexes, identifiers, binary images, and empty collections.
This includes orders, payments, booking deposits, application authorization records,
settings, counters, and any future application collections. It also captures
`backend/.env`, the running application's environment, the Nginx configuration,
the deployed source revision, and uncommitted application-source changes. Provider
accounts and machine-specific SSH identities are outside this website backup.

Uploaded files stay in the existing retained media mirror. Each full snapshot
contains a checksum inventory, and the backup refuses success unless the mirrored
media matches that inventory. Database, filesystem, and configuration capture are
separate operations; the database snapshot is consistent, but this is not an atomic
whole-server image. Historical media must be recovered by matching checksums when a
filename has since changed. Missing original files cannot be reconstructed.

Encrypted snapshots are retained in `encrypted-full-snapshots/<UTC timestamp>/`,
with chunks below GitHub's per-file limit and checksum manifests.
`full-backup-status.json` reports the latest completed encrypted snapshot without
revealing customer records. The job fails if encryption, export, media verification,
or GitHub upload fails. Plaintext staging is temporary and removed after success
or failure; no additional server backup schedule is installed.

See [the full recovery guide](guides/Full%20Website%20Backup%20and%20Recovery.md).
The workflow change must reach GitHub `main` before the existing daily schedule can
use this expanded coverage. Verify a successful run before relying on it.

DigitalOcean's managed MongoDB service also includes provider-controlled daily
cluster backups and seven-day point-in-time recovery. Its restore controls were
checked on December 24, 2026, but no cluster was restored or created. These built-in
provider features are separate from the requested GitHub backup. Paid Droplet
backups remain disabled; no separate DigitalOcean backup service was enabled.
See [DigitalOcean's managed MongoDB backup features](https://docs.digitalocean.com/products/databases/mongodb/details/features/).

### Daily GitHub catalog and media backup

The `Daily Complete Website Backup` GitHub Actions workflow runs once every
24 hours at midnight in America/New_York (04:00 UTC during daylight time /
05:00 UTC during standard time). It runs independently of both Macs and can also be started
manually from the Actions tab. GitHub can delay scheduled runs.

It reads products and collections, including hidden and sold items, subcollections,
and store settings directly from production MongoDB over SSH, and downloads the
server's uploaded media. It commits the result to `backups/pineneedledesigns.website/`
on the `daily-backups` branch, retaining deleted media, older catalog snapshots, and replaced files.
It uses the existing `DO_HOST`, `DO_USER`, and `DO_SSH_KEY` repository secrets and
the monitor's pinned SSH host key. Database credentials stay on the server.
Backup commits use `GITHUB_TOKEN` and do not trigger production deployment.
Each run also copies the current media recovery, Etsy, and provenance logs plus
their supporting manifests from `main` into `daily-backups`. The provenance ledger
records replacement reasons, owner-confirmed Etsy sources, Farmer's custom sold
notice, current filenames, and which historical files were superseded or retired.
A failed download or upload fails the workflow; check Actions for results and
GitHub failure notifications. The run summary reports missing referenced files;
a successful backup cannot recover originals already missing from the server.
Files of 100 MiB or more cause the Git upload step to fail rather than silently skip them.

The catalog/media portion remains readable in GitHub. The encrypted full-snapshot
portion described above covers the complete database and private recovery settings.
Never add unencrypted private customer data or credentials to this public repository.

The former Mac LaunchAgent was removed. Its last local files remain at
`~/Website Backups/pineneedledesigns.website/`. The optional local installer and
manual backup script remain available, but are not required for the daily workflow.
The backup folder is outside the served `docs/` directory. Runtime locks and logs
are ignored by Git. Browse the current backup on GitHub’s `daily-backups` branch. The older backup
on `main` remains unchanged. To download the daily copy, clone or check out
`daily-backups` separately; pulling `main` does not download that branch’s files.

- `site/uploads/` mirrors website `/uploads/` URLs, including files no longer referenced by the catalog.
- `collections/Collection Name [ID]/` groups collection metadata and cover media. Its
  `products/` folders contain each item's `product.json`, readable `item-details.md`,
  `media.json` mapping files to original website URLs, and available photos/videos
  in `media/`. Products assigned to a subcollection appear under
  `subcollections/Subcollection Name [ID]/products/`. Complete records retain tags/filters,
  descriptions, sizes, prices, options, ordering, and original database relationships.
  Media files are hard links to the original path backups, so they open normally
  without duplicating video storage. IDs distinguish items with identical names.
- `collections/index.json` lists current folders; folders for removed or renamed items remain.
- `catalog-snapshots/` retains timestamped catalog records for restoring media associations.
- `replaced-files/` retains previous files when an existing upload is replaced.
- `removed-items.md` and `removed-items.json` separate removed items with retained backups,
  removed items with no backup, and files already missing when first observed. They include
  original media paths or catalog IDs, last-seen and first-detected-missing times, and
  retained recovery paths. Existing recovery files stay in their original folders.
- `removal-history.jsonl` appends observed removals and reappearances without repeating
  the same absence every day. `removal-state.json` preserves last-seen observations.
- `website-catalog-audit.json` archives dashboard product, collection, and sub-collection
  actions with UTC timestamps. Creates retain the saved catalog record, edits retain
  changed fields with their before and after values, and deletes retain the prior
  catalog record. The audit includes collection changes that detach or promote a
  product placement. Audit intent is saved before the action. Pending and failed
  events identify actions that may need review after an interruption.
- `website-deletion-audit.json` contains catalog/media deletion audit records from the
  website. New dashboard product, collection (including cascades), subcollection, and
  product-media deletions record UTC start/completion times in MongoDB. Automatic video
  conversion cleanup and rejected-photo cleanup also record specific reasons. Every removal
  report and new removal history entry includes a reason and its evidence source;
  unmatched removals are explicitly marked cause unknown. Audit intent
  must be saved before deletion; failed or interrupted actions are never reported as
  confirmed completed deletions. An operation may partly complete before failure.
  Future authenticated dashboard actions also retain the verified Cloudflare email
  and subject identifier in MongoDB, with a server-generated request reference
  shared by related catalog and media events. Authentication must supply a verified
  email or subject before a protected request proceeds. Local development is
  explicitly labelled; older events and internal callers without request context
  remain unattributed. Tokens, cookies, and request bodies are never stored.
  Readable catalog snapshots and audit reports exclude the private actor and
  request-reference fields; the encrypted full database backup retains them.
- Exact action times are available only after this feature is deployed. Direct database
  edits and manual disk changes are detected between checks;
  they do not have dashboard deletion timestamps. Historical missing files have unknown
  deletion dates. Items created and deleted between checks can be logged by the website
  audit but cannot be recovered unless a backup captured their contents.
- `backup-history.jsonl` appends a timestamp and file/missing counts for every completed
  backup, including runs with no catalog or media changes. Each successful daily run
  uploads this log to GitHub. Failed runs remain visible in GitHub Actions.
- `missing-files.txt` lists every currently missing referenced media path, with the
  last check timestamp; it is refreshed even when the list is unchanged.
- `backup-status.json` records the latest completed backup, SHA-256 checksums, and missing media links.
- GitHub Actions shows daily job results and failures. The retained local
  `backup.log` and `backup-error.log` describe the former Mac job.
- Historical local `activity.jsonl`, `monitor-state.json`, and `pending-alerts.json`
  are retained. The local scheduled backup no longer monitors changes or sends alerts.

Website deletions do not delete retained backup files. Interrupted transfers do not
replace completed files. The daily workflow works while both Macs are offline;
uploads deleted before a successful backup cannot be recovered by this job.
Existing missing media is reported rather than replaced with blank files. There is
no automatic pruning of old snapshots or replacement files.

For an easy local refresh, double-click **Refresh Local Backup.command** inside
`~/Website Backups/pineneedledesigns.website/`. It opens Terminal, downloads current
catalog records and uploads, reports the result, and opens the backup folder.
Keep Terminal open until it finishes. The command keeps older media and snapshots;
it does not delete local backup files when items are removed from the website.
Review `backup-status.json` and `missing-files.txt` for completion and missing media.
This remains an on-demand local refresh; the independent daily GitHub backup continues.

Install or refresh this shortcut on another Mac from the repository root with
`/usr/bin/python3 scripts/install-local-backup-shortcut.py`. The Mac needs the existing
server SSH key at `~/.ssh/pineneedles_deploy`, SSH access, Python 3, and rsync.
The installer copies the current backup script locally and does not enable a schedule.
Run the installer again after backup-script updates to refresh that installed copy.

You can also run a manual backup from the repository root with
`/usr/bin/python3 scripts/backup-uploaded-media.py`.
Verify backup retention with `python3 tests/media-backup.test.py`.

The backup folder includes `RESTORE.md` and `restore-uploaded-media.py`. Preview a
restore with `/usr/bin/python3 restore-uploaded-media.py` from that folder. Add
`--apply` to restore missing media and catalog records; existing website files and
records are preserved. `--snapshot catalog-snapshots/FILE.json` selects earlier
catalog data. Restore verifies backup checksums and casts saved IDs/dates back to
MongoDB types. It does not restore orders/payments or roll back existing records.

## External uptime monitoring

The separate `Catalog and File Monitor` workflow runs once daily at 12 AM Eastern. The separate daily backup also runs at 12 AM Eastern. It reads all catalog records (including hidden/sold products) and the actual
uploads directory through SSH, using existing repository secrets and a pinned host
key. It emails `muhachris297@gmail.com` for new uploads, deleted/restored media, and
added/deleted/restored product, collection, and subcollection records. Initial
state comes from the existing monitor baseline; previously missing originals do
not generate repeated deletion alerts. State and pending messages persist in a
separate Actions cache. Failed inventory reads never count as mass deletions and
send a monitoring-failure email. This does not copy backup files into GitHub;
the daily backup workflow is a separate task. Like uptime monitoring, changes between
checks can be missed and GitHub schedules/cache retention have limitations.

The `External Uptime Monitor` GitHub Actions workflow checks the public homepage
and `/api/health` every six hours, at minute 17 in UTC, independently of DigitalOcean
and both Macs. It retries failed probes three times and emails
`muhachris297@gmail.com` through Resend when a confirmed outage starts and when the
site recovers. After detecting an outage, that run rechecks every 15 minutes for
up to five hours, stopping as soon as the site recovers. If it remains down, the
next scheduled six-hour run continues monitoring. Healthy runs finish immediately.
It uses the verified notification sender and the repository's
existing `RESEND_API_KEY` secret; no SSH connection to the website is required.
Run it manually from Actions with `send_test_email` enabled to test delivery.

Notification state is retained in GitHub's Actions cache, including when the site
or mail service fails. Missing or evicted state may cause a repeated outage email.
GitHub can delay or drop scheduled runs; in public repositories it disables
schedules after 60 days without repository activity. This is a periodic external
check, not a guaranteed real-time paging service. Outages between checks can be
missed. View the workflow history to confirm the monitor itself is running.

### Storefront browsing

Use the large forest-green buttons with white arrows to browse product photos and
videos or move between items in a homepage collection slider. Gallery and product
controls have larger touch targets on phones. Swipe gestures and keyboard left/right
navigation remain available when the gallery or product slider has focus.

## API Endpoints

### New Arrivals user guide

Open **Dashboard → Settings → New Arrivals** to control the homepage slider.
The default is **Latest only**, showing the ten newest available products with photos.
Choose one of three modes:

- **Latest only:** show 1–10 newest products automatically.
- **Latest + custom:** set the number of latest products and custom picks separately,
  with 1–10 items in total. For example, five latest plus four custom shows up to nine.
  Either count may be zero when you want just one item.
- **Custom only:** choose 1–10 products yourself.

Search by product or collection to choose custom picks. Use the arrow buttons to
set their order. Latest products appear first in mixed mode, followed by custom
picks; a product appears only once. Sold products, products without photos, and
hidden collections are excluded. Picks remain saved when sold or unavailable,
so remove or replace them if needed. Unfilled custom spaces stay empty rather
than being filled automatically. The preview shows exactly which available items
will appear. Use **Save New Arrivals** to apply changes, or turn off the section
with **Show New Arrivals on the homepage** and save. These controls have their own
save button and do not change checkout preferences or product collection assignments.

### Orders user guide

The dashboard Orders page is a text-only record of item names, selected options,
quantities, prices, totals, customer details, and order activity. It does not show
product photos/videos or provide product/media links. Editing an order uses a
text-only item list. Existing payment, inventory, cancellation, and refund controls
continue to work. Order responses also omit media stored in older checkout snapshots;
new snapshots exclude media. This does not delete product media or historical orders.

The backend provides the following cart API endpoints:

- `GET /api/cart` - Get current cart items
- `POST /api/cart` - Add item to cart (body: `{ product: {...} }`)
- `PUT /api/cart/:id` - Update item quantity (body: `{ quantity: number }`)
- `DELETE /api/cart/:id` - Remove item from cart
- `DELETE /api/cart` - Clear entire cart
- `GET /api/health` - Health check

## PayPal Booking Deposits

PayPal deposits for First Fittings and Bridal appointments are disabled by default. To enable them, set this server environment variable and restart the server:

```bash
PAYPAL_BOOKING_DEPOSITS_ENABLED=true
PAYPAL_CLIENT_ID=your_live_paypal_client_id
PAYPAL_CLIENT_SECRET=your_live_paypal_client_secret
```

Store all three values as GitHub Actions secrets for production deployment. An omitted flag or missing PayPal credential keeps deposits disabled and sends customers directly to the corresponding Google Calendar booking page.

## Order Email

Local development sends through Gmail SMTP when `EMAIL` and `EMAIL_APP_PASSWORD` are set in `.env`.
Production sends through the Resend HTTPS API because DigitalOcean blocks outbound SMTP. Configure these deployment values:

```bash
RESEND_API_KEY=re_...
RESEND_FROM=orders@pineneedledesigns.store
```

The sending domain must be verified in Resend before production messages can be delivered. `RESEND_API_KEY` belongs in GitHub Actions Secrets; never commit it or the local `.env` file.

## Sessions

Sessions are stored in the ignored `.sessions` directory so carts survive server restarts. Production requires a strong `SESSION_SECRET` stored in GitHub Actions Secrets. Local development uses a development-only fallback.

## Cart Features

- **Session-Based**: Cart persists across page refreshes and browser sessions
- **Auto-Open**: Cart sidebar opens automatically when items are added
- **Real-time Updates**: All cart operations sync with the backend
- **Loading States**: Visual feedback during API calls
- **Error Handling**: Graceful handling of network errors

## Project Structure

```
├── frontend/src/
│   ├── components/
│   │   ├── CartSidebar.vue    # Cart sidebar component
│   │   ├── GlobalHeader.vue   # Site header with cart icon
│   │   └── ...
│   ├── stores/
│   │   └── cart.js            # Pinia store for cart state
│   ├── views/
│   │   ├── CollectionView.vue # Product collection pages
│   │   └── ...
│   ├── data/
│   │   ├── siteContent.js     # Static policy/about content and homepage slides
│   │   └── productTemplates.js # Reusable dashboard option templates
│   └── router/
│       └── index.js           # Vue Router configuration
├── backend/src/               # Express API and MongoDB catalog
├── docs/                      # Ignored production output, generated during deployment
├── package.json
└── README.md
```

## Development Notes

- Cart data is stored in Express sessions (in-memory by default)
- CORS is configured for local development
- Session cookies expire after 24 hours
- All API calls include credentials for session management

## Readable email notifications

Commit notifications use the organization’s shared commit-email workflow. Pine
Needle outage/recovery alerts, catalog and uploaded-file activity, backup notices,
booking deposits, order confirmations, receipts, payment changes, cancellations,
and refunds use large email text (22px body, 34px titles, 28px section headings),
clear headings, bold item names or field labels, spacing, and wrapping text.
Order item tables include column headers. Status labels state OK or FAILED in
words. Plain-text alternatives remain available. Text-only backend notices gain
an escaped HTML version in the shared mail sender, for both SMTP and Resend.

Check notification formatting without delivering email:

```sh
node --experimental-test-module-mocks --test tests/email-accessibility.test.mjs tests/uptime.test.mjs
python3 tests/email-accessibility.test.py
python3 tests/media-backup.test.py
```

### Clearance, Holiday, Seasonal and additional collection assignments

Keep an item's **Primary collection** and **Filter/Sub-Collection** set to its
product type (for example, Shirts → T-Shirts). In either Create Item or Edit Item,
use **Additional collections → Add another collection** to add Seasonal → Winter
or another collection/sub-collection. Add another row for each placement, including
more than one season when appropriate. Remove a row to stop showing the item there.
Saving updates one product: stock, sales, media, prices and purchase options stay
shared across every placement. Item drafts retain these choices.

The Seasonal collection starts with Spring, Summer, Fall and Winter filters.
Initial setup assigns America She's Beautiful to Summer; Autumn Cowgirl, Boo-Jee
Boa and Mischief Witch and Her Cat- Blinged Out to Fall; and SNOW DIVA T-shirt to
Winter. Their existing product-type collections remain assigned. This runs once
on the first backend start after deployment; later dashboard changes are retained.
Other products and future seasonal assignments are chosen manually in the dashboard.

Clearance is also available as a collection, including when it is empty. Add it
through **Additional collections → Add another collection → Clearance**, leaving
**Sub-collection** at **All / no sub-collection**. The item keeps its existing
collection assignments. Clearance membership does not automatically change prices;
choose clearance items and set their prices explicitly in the dashboard. Initial
setup creates or reuses Clearance once, preserving any existing contents and later
owner changes.

Holiday has its own collection with Christmas, Easter, Halloween, Independence
Day, New Year's Day, St. Patrick's Day, Thanksgiving and Valentine's Day filters.
Use **Additional collections → Add another collection → Holiday**, then choose
the holiday. Initial setup also lists Boo-Jee Boa and Mischief Witch and Her Cat-
Blinged Out under Holiday → Halloween, keeping their Shirts and Seasonal → Fall
placements. Winter designs such as Snow Diva are not automatically labeled
Christmas. Add other holiday placements and manage holiday sub-collections in the
dashboard. This setup runs once and preserves later owner changes.

Deleting a sub-collection clears only that sub-collection assignment. Deleting a
collection deletes its exclusive products, but retains shared products in their
other collections. **Delete Item** removes the product from every collection;
remove an additional placement in Edit Item to remove just one listing.

### Storefront collection groups

Jewelry, Purses & Bags, and Pants are storefront browsing categories. Jewelry
groups Necklaces, Bracelets, and Earrings; Purses & Bags groups Myra, Adirondack
Chic, and Upcycled Logos; Pants groups Jeans and Shorts. These are separate
collections, not merged records or subcollections. Each keeps its own products,
dashboard settings, and filters. Subcollections are filters within an individual
collection. Items can also have additional collection placements with shared
inventory, as described above.

The category-page **Browse All Collections** button returns to the complete
category list and uses the same collection button styling as the rest of the
website. Page guidance explains the relationship between categories, collections,
and filters.

Homepage and collection browsing cards place their text on a solid panel below
the photo. Grouped categories list their separate collections as labelled badges;
individual collection cards list their visible subcollection filters. Names wrap
instead of being truncated, and hidden filters stay excluded from the cards.

### Show on website

Each item has a **Show item on website (all collections)** checkbox in Items and
Edit Item; Create Item also offers **Show on website**. Uncheck it to hide the
item from every storefront collection and New Arrivals while retaining its stock,
media, assignments, and dashboard access. Check it again to restore visibility.

Each collection has a **Show collection on website** checkbox in Items and a
**Show on website** checkbox in Manage Collections. Unchecking hides that
collection's page, navigation links, and listings. An item shared with another
visible collection can still appear there. Hiding a collection does not change
individual item settings; restoring it shows only items whose own checkbox is on.
New Arrivals includes an item only when it has a visible collection placement.
Visibility changes save immediately from Items or Manage Collections; visibility
changes in Create Item or Edit Item save with the form. Hidden collections also
return not found through direct storefront collection links and endpoints.

Every existing item, collection and sub-collection is enabled once when these
visibility controls are first deployed. All new items, collections and
sub-collections default to shown. During **Create Item**, **Show on website**
starts checked; uncheck it before uploading/saving to create a hidden item.
Subsequent server starts preserve your choices and do not re-enable hidden content.
Starting a fresh item resets its checkbox to checked; saved drafts keep their choice.

Each sub-collection has its own **Show on website** checkbox under **Manage
Collections → Filters/Sub-Collections**. Unchecking hides its filter and its item
placements, including from the parent collection's **All** view and New Arrivals.
An item with another enabled placement can still appear there. Re-enabling a
sub-collection does not override the item or parent collection's own setting.

### Dashboard updates and release timeline

Use the discreet **Version history** link at the bottom of **Settings** to view
What’s New and the expandable dashboard history. The timeline opens only when selected. Categories and bullets are alphabetical; dated entries run newest first.
The history is reconstructed from documented changes on `main`, grouped by date,
not from deployment timestamps. No numbered app versions or GitHub releases existed
when this history was added. Entries without a recorded release date show **TBD**. This does not establish
whether their code is deployed. Record release dates only when verified.
The existing site-wide history remains in `RELEASE_NOTES.md`.

The installed app checks for dashboard client changes, including shared code used
by the dashboard, theme tokens, icons, the manifest, and notification/worker code.
Website-only deployments, catalog data edits, media records, backups, and dependency
metadata alone do not trigger an app update. Server-side and catalog changes are
served live and do not require an app installation. Existing installations need to adopt the corrected worker before this behavior
applies; timing depends on browser update checks and the saved update preferences.
Subsequent unchanged dashboard deployments keep the same worker bytes.
If an update is available, the existing alert preferences, delay, Later option,
and Settings install controls still apply. If the app says it is current after a
website-only deployment, that is expected.

Release notes are maintained in `frontend/src/data/dashboardReleases.js`, with
historical source commit references for verification. The same data renders both
the in-app timeline and `DASHBOARD_RELEASE_NOTES.md`. After editing it, run
`node frontend/scripts/dashboard-release-notes.mjs`, then verify with
`node frontend/scripts/dashboard-release-notes.mjs --check`. Keep the site-wide
notes consistent and preserve historical entries.

`frontend/scripts/dashboard-release.mjs` computes the dashboard fingerprint from
source inputs, independently of Vite chunk names and deployment time. It follows
relative dependencies from the dashboard components and shell. Bootstrap and the
dashboard route block are included without following storefront routes. If the
router boundary changes, the production release step fails for review instead of
silently omitting routes. When adding another installed-app entry point or static
asset, include it in these inputs and extend the focused tests. Production publishing
injects this fingerprint into `sw.js`; the storefront stylesheet cache-busting token
continues to change independently. Do not stamp a timestamp or Git SHA into the worker.
