# Release history audit

Audit date: December 22, 2026 (America/New_York).

## Evidence reviewed

- Checked all 75 historical dashboard source references against GitHub commit records and retrieved their change details. Every reference resolves; every recorded historical date agrees with the source commit's author date in Eastern time.
- Reviewed the current dashboard release data, generated Markdown companion, site-wide release notes, README, and relevant application behavior for drafts, update detection, and Success Story publishing and navigation.
- The current application packages do not declare numbered versions. Historical entries identify source changes, not independently verified production releases. No version numbers or deployment dates were invented.
- Added existing source references for the current update detection, draft protection, and Success Story changes. The discreet link and audit corrections are pending working-tree changes.
- GitHub returned no releases, so there was no existing draft prerelease to reconcile.

## Corrections

- Replaced “TBD · Not yet published” with “Release date TBD.” An unrecorded release date does not prove the code is absent from production.
- Clarified in the timeline, generated notes, and README that historical dates identify source changes rather than verified deployment dates.
- Corrected the storefront slideshow description: multiple photos in one story can enable automatic advance; multiple separate stories are not required. Existing pause and reduced-motion behavior still applies.
- Replaced the README's guaranteed first-update wording with browser-check and update-preference timing.
- Expressed historical arrow measurements in equivalent points, preserving their original meaning.
- Preserved existing change entries, historical dates, newest-first ordering, and alphabetical categories and bullets.

## Verification and limits

- All 20 focused checks passed across dashboard releases, item drafts, story editing, story upload forms, and Success Stories.
- The generated dashboard companion matches its source, and Git diff whitespace checks pass.
- Historical commits establish what changed in source. This audit does not establish every historical deployment time, prove every past behavior in a running historical build, or claim that the selected history covers every repository commit.
- No build, deployment, version change, push, or release publication was performed for this audit.
