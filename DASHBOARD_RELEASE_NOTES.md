# Dashboard release notes

Dashboard changes only, newest first. Historical dates identify recorded source changes, not confirmed deployment dates. Numbered versions were not recorded for these entries. TBD means the release date has not been recorded.

## TBD

Dashboard updates and a clear history of what changed.

### App updates

- App update prompts now follow changes to the dashboard and its shared app code, instead of appearing after every website deployment.
- Storefront changes, catalog content, backups, and deployment timestamps no longer create dashboard app updates.

### Item drafts

- Create Item saves the latest details and media before opening another dashboard page, and keeps the editor open with a warning if the draft cannot be saved.
- Draft save status is visible while creating an item, and overlapping automatic saves keep one draft with the latest entered details.
- Reloading or closing an unfinished item shows a browser warning when supported, helping protect unsaved work.

### Release notes

- Dashboard Settings includes a discreet Version history link at the bottom, opening a dated release timeline with alphabetized categories and change bullets, plus expandable history.
- History dates identify recorded source changes; TBD means the release date has not been recorded, rather than confirming deployment status.

### Security

- Catalog and uploaded-media audit records identify the verified Cloudflare account responsible for future dashboard actions, with a shared request reference for related changes. Account identities stay out of readable GitHub backup reports and are retained in encrypted full backups.
- Collection deletion cannot remove more than one exclusive product at a time; larger cleanups require deleting products individually.
- Five distinct client IPs within 30 minutes trigger a 24-hour dashboard cooldown; rotating VPN exits count as IP changes, and stored identities and addresses are keyed hashes.

### Success Stories

- Dashboard Home lets you preview and publish photos to an existing Success Story or create a new story for the homepage slideshow.
- Edit Success Story titles and descriptions, replace photos in place or delete them after confirmation. Stories with no photos stay in the dashboard until you add a photo.
- Photo uploads explain unsupported or oversized files and report unreadable previews before publishing.
- Publish a photo with the title, story text, and photo description left blank, or choose an existing Success Story to add it there. Empty text stays blank on the homepage.
- Save applies story text and photo changes together, with one button for new photos, replacements, or text-only edits.
- Saving a Success Story opens its saved photo on the homepage and pauses the slideshow there; unsuccessful saves keep the editor open.
- Upload notifications confirm successful Success Story saves, stay visible after returning to the homepage, and report server errors, interrupted uploads, and session failures.

## November 11, 2026

Collection placements and website visibility.

### Collections

- Additional collection placements let one item appear in seasonal, holiday, or clearance collections while sharing stock, media, prices, and options.
- Shared items survive collection deletion and appear only once in New Arrivals.

### Website visibility

- Show on website controls hide or restore items, collections, and sub-collections while keeping hidden content editable in the dashboard.
- Visibility choices survive restarts, and new items start with Show on website checked.

## November 10, 2026

New Arrivals controls and reliable inventory and uploads.

### Inventory

- Sold status follows quantity automatically; the read-only control explains why items with positive stock remain available.

### Media

- Photo and video uploads use readable product-based filenames and reserve unused numbers to protect retained media.

### New Arrivals

- Choose Latest only, Latest + custom, or Custom only, with searchable picks, ordering, a homepage preview, and a show/hide switch.
- Set a total of one to ten items; duplicate products, sold items, missing photos, and hidden collections are skipped.

## November 6, 2026

Text-only order records.

### Orders

- Order editing loads item names, prices, stock, and internal inventory references without product media.
- Order records exclude product media and links while preserving payment actions and inventory behavior.

## September 21, 2026

App navigation and payment-aware prompts.

### App navigation

- Return to the dashboard after opening the storefront from the app.

### Orders

- Payment-aware prompts clarify order actions.

## September 20, 2026

Safer order management and login recovery.

### App recovery

- Refresh the app separately from resetting login and the Cloudflare Access session.

### Items

- Item-only edits avoid unnecessary media uploads.

### Notifications

- Dashboard errors use consistent notifications.
- Order cancellation reports whether the customer notification succeeded.

### Orders

- Clover-only refunds have explicit safeguards.
- Order deletion requires payment verification.
- Order numbers can be changed safely with Clover synchronization.

## September 7, 2026

Appointment fixes.

### Appointments

- Appointment handling fixes improve the booking workflow.

## August 23, 2026

Refunds, email retries, and deletion fixes.

### Orders

- Clover refunds, email retries, and order deletion receive reliability fixes.

## August 22, 2026

Order editing and refund workflows.

### Orders

- Order editing and Clover refund workflows include safety checks.
- Orders can be permanently deleted through a dedicated control.

## August 21, 2026

Consistent size controls and protected uploads.

### Items

- Dedicated sizes replace primary sizes when selected, with explicit skirt, jacket, and shirt labels.
- Size selection is consolidated and uploads have additional safeguards.

## August 20, 2026

Generic size labels.

### Items

- Generic size labels are used consistently.

## August 18, 2026

Clover payments.

### Payments

- Payment handling moves to Clover.

## August 6, 2026

Media processing and photo cropping fixes.

### Items

- Missing XL sizes are restored.

### Media

- Media processing feedback and page loading are improved.
- Photo cropping and video uploading receive fixes.

## August 4, 2026

Item saving, restocking, and app launches.

### App navigation

- Installed app launches stay on the dashboard.

### Items

- Dashboard item saving receives fixes.
- Item deletion is available from the editor and recent items.
- Restocking and sweatshirt sizes are improved, and legacy sizes follow item type.

## July 21, 2026

Background notifications and alert preferences.

### Notifications

- Alert type toggles receive improvements.
- Background push notifications receive reliability fixes.

## July 19, 2026

App updates, alerts, and footer appearance.

### App updates

- Saved update controls, badge behavior, and configurable update alerts are improved.

### Appearance

- Dashboard typography, glass footer appearance, and touch interactions are refined.

### Notifications

- Order and booking notifications can be customized.

## July 17, 2026

Push notifications, access security, and iPhone safe areas.

### Appearance

- Dashboard headers respect the iPhone status area, with an app-only transparent status setting.

### Notifications

- Web push notifications are available in the installed app.

### Security

- Dashboard APIs are protected with Cloudflare Access.

## July 14, 2026

Local drafts, photo editing, and mobile navigation.

### Appearance

- Glass effects and footer depth are adjustable.

### Drafts

- Item drafts save locally and have a dedicated dashboard page.

### Media

- Photo cropping has expanded controls, contained handles, and reachable actions.

### Navigation

- Item save actions remain visible on mobile.
- Recent dashboard tiles navigate to their corresponding pages.

## July 13, 2026

Complete item editing and collection controls.

### Collections

- Collection renaming opens in an overlay.
- Filters/Sub-Collections are optional when creating or editing items.

### Items

- Item editing restores all fields and fixes duplicate sizes and editor loading.
- Shoe sizes use dropdowns with whole sizes from six through twelve.

### Navigation

- Dashboard navigation supports taps and drag selection with a liquid glass appearance.

## July 12, 2026

Managed video and style-specific item details.

### Items

- Bling pricing and storefront product fields synchronize with dashboard edits.
- Managed video uploads are available in the dashboard.
- Style is a built-in property with style-specific descriptions.

## July 10, 2026

Inventory, collection management, and mobile editing.

### Collections

- Collection deletion uses two in-app confirmations with accessible management controls.

### Items

- Dropdown options are alphabetized, and shirt size and color templates are available.
- Inventory quantities can be managed in the dashboard.
- Item editing matches creation and only asks to discard when changes are unsaved.

### Navigation

- Mobile layouts keep editing actions and drag-select navigation reachable.
