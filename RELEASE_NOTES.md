# Release notes

## TBD

### App updates

- App update prompts now follow changes to the dashboard and its shared app code, instead of appearing after every website deployment.
- Storefront changes, catalog content, backups, and deployment timestamps no longer create dashboard app updates.

### Backups

- Complete website backups include encrypted full database and private recovery settings, preserving BSON types, indexes, and collection options alongside verified uploaded media in the existing GitHub backup folder.

### Catalog

- Bags and jewelry now have dedicated collection pages and menu headings: JEWELRY lists Necklaces, Bracelets, and Earrings; BAGS lists Myra, Adirondack Chic, and Upcycled Logos. Existing Purses and Chic Jewelry links open the corresponding category page, and empty jewelry collections are clearly marked Coming Soon.
- Catalog and homepage shopping links now start with Purses & Bags, Jewelry, Jackets, and Pants. Pants leads to Jeans and Shorts, while existing collection products, dashboard organization, and subcollection filters remain intact.
- Clearance is available as a dedicated shopping collection and an additional dashboard item assignment, preserving existing product collections and shared inventory. Clearance items and prices are chosen in the dashboard.
- Daily backups now include timestamped dashboard catalog history for product, collection, and sub-collection changes, with before-and-after values for edited fields.
- Dashboard New Arrivals controls offer Latest only, Latest + custom, and Custom only modes, with 1–10 total items, searchable product picks, custom ordering, a homepage preview, and a show/hide switch. New stores keep the ten-newest-items default; mixed selections avoid duplicate products and skip sold items, missing photos, and hidden collections.
- Dashboard photo and video uploads now use readable product-based filenames, preserve existing canonical names, and reserve unused numbers to avoid overwriting retained media.
- Dashboard sold status has a grayed-out checkbox, readable stock guidance, and an information dialog when clicked, explaining why items with positive quantity remain available.
- Holiday shopping has its own collection with Christmas, Easter, Halloween, Independence Day, New Year’s Day, St. Patrick’s Day, Thanksgiving, and Valentine’s Day sub-collections. Explicit Halloween designs are also listed there while retaining their product and seasonal assignments; other holiday placements are managed in the dashboard.
- Inventory status now follows quantity automatically: sales mark items sold only at zero, and returns or restocking make positive quantities available again. Dashboard stock status is read-only, and inventory changes immediately refresh the storefront catalog.
- Item photo and video navigation dots now use solid dark gray for unselected media and a larger teal dot for the current selection, with white borders, larger tap areas, and clear keyboard focus.
- Local catalog and media backups can be refreshed by double-clicking Refresh Local Backup.command in the backup folder, with visible completion status and preserved historical files.
- Seasonal shopping includes Spring, Summer, Fall, and Winter sub-collections. Dashboard item creation and editing support additional collection placements with shared stock, media, prices, and options; shared items survive collection deletion and appear only once in New Arrivals.
- Show on website checkboxes control individual items across all collections, entire collections, and individual sub-collections. All existing content is enabled on initial setup, and new items start checked with an option to uncheck during upload. Hidden content stays editable in the dashboard, is excluded from public listings and New Arrivals, and can be restored without changing stock or assignments. Hidden sub-collection placements are also excluded from the parent collection’s All view; shared items remain visible through other enabled placements. Later restarts preserve checkbox choices.
- Snow Diva’s stock status now matches its six available items, restoring it to the homepage slider; its photo uses a readable filename with the previous URL preserved.
- Website deployment builds production files on the server; generated website files are no longer tracked in Git, while catalog and media backups remain separate.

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

### Storefront

- Added Success Stories below booking on the homepage, starting with a large Halloween bridal portrait. The carousel loads its stories and photos from a dedicated MongoDB collection, with previous and next arrows and automatic advance when more than one photo is available, including multiple photos in one story.
- Browse All Collections on category pages uses the website’s shared collection button styling, and browsing guidance explains that grouped collections keep their own items and filters.
- Corrected a spelling error in the page shown for invalid URLs.
- Homepage and collection browsing cards show titles, item counts, and clearly labelled collection or subcollection badges on solid panels below their photos, keeping text readable without image overlays.
- Success Stories photo arrows keep matching green backgrounds and white chevrons while hovering, clicking, and changing photos, with shadow feedback and visible keyboard focus.
- Success Stories photo arrows use compact, softly rounded buttons with clear chevrons, hover contrast, and visible keyboard focus.

### Success Stories

- Dashboard Home lets you preview and publish photos to an existing Success Story or create a new story for the homepage slideshow.
- Edit Success Story titles and descriptions, replace photos in place or delete them after confirmation. Stories with no photos stay in the dashboard until you add a photo.
- Photo uploads explain unsupported or oversized files and report unreadable previews before publishing.
- Publish a photo with the title, story text, and photo description left blank, or choose an existing Success Story to add it there. Empty text stays blank on the homepage.
- Save applies story text and photo changes together, with one button for new photos, replacements, or text-only edits.
- Saving a Success Story opens its saved photo on the homepage and pauses the slideshow there; unsuccessful saves keep the editor open.
- Upload notifications confirm successful Success Story saves, stay visible after returning to the homepage, and report server errors, interrupted uploads, and session failures.

## November 7, 2026

- Item-gallery arrows now sit within 4.5pt of the product-card edges, with responsive
  spacing and 33pt minimum buttons on narrow phones. Navigation dots follow the photo.
- Improved narrow-screen collection headings, grid sizing, long product text, option
  selectors, and cart controls to reduce crowding and horizontal overflow.

- Available items keep Add to Cart active. Missing selections open a required-options
  dialog; fully selected items add directly with their selected pricing.
- Item-gallery arrows have independent styling and SVG icons, with dedicated space
  beside the photos on desktop and mobile. Other site arrows retain their styling.

- Standardized the portrait asset name and clarified sold-placeholder wording in media records.
- Current media classification now uses two independently alphabetized lists:
  Never lost originals plus Confirmed Etsy media, followed by Unconfirmed replacements.
- Recovery documentation now records each media replacement reason, explicitly
  confirms all 34 Etsy-sourced photos, and explains Farmer's custom sold notice.
  Daily backups refresh these logs and supporting manifests from `main`.
- Media-gallery and homepage product-slider arrows now use forest-green buttons,
  larger white chevrons, white borders, and larger touch targets on phones and desktops.
- Baby I’m a Wild Card now has a photo captured from its working video.
  Removed the Shirts collection’s obsolete missing fallback image reference.

## November 6, 2026

- Orders are text-only records. New order snapshots exclude product media, and
  responses filter media and product links from older snapshots. Order editing
  loads only item names, prices, stock, and internal inventory references.
- Product media, historical orders, payment actions, and inventory behavior are preserved.
