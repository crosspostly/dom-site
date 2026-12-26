# Marketplace contacts — 26 December 2026

## Scope and sources

- Canonical production: `https://clubika.online/` (GitHub Pages; `CNAME` is `clubika.online`). Russian landing: `/clubika-hospitality/ru/`. Cloudflare Pages projects for hotel pilots, review service and bot are separate and were not modified; the canonical root is not assigned to them.
- `ceo@clubika.online` remains the address for marketplace enquiries. `https://t.me/daoqub` is the already-public business contact on the live [studio](https://clubika.online/studio/#contact) and [hospitality portfolio](https://clubika.online/portfolio/hospitality-en/), consistent with the verified project contact register. No private phone, WhatsApp inference or other personal contact published.
- Visible email and Telegram links in the hero and footer on both languages, labeled and touch-sized. Footer and portfolio navigation, old studio anchors, partner/traveler account paths, manual fallback, legal texts, API configuration, permissions and deployment host unchanged.

## Verification

- [PR #1](https://github.com/crosspostly/dom-site/pull/1), source `60acb737ad6f85e00e5dd535249bca8e641695b4`; [GitHub Pages deployment #51912491603](https://github.com/crosspostly/dom-site/actions/runs/51912491603) completed: build, deploy, report-build-status all successful.
- 14 source assertions passed: source canonical/existing URLs, both direct links in hero/footer, unchanged forms/scripts and H1 count, no inserted phone/WhatsApp. GitHub branch content read back exactly for all three files.
- Actual canonical pages inspected in the live browser at viewport 500×385 CSS pixels (document viewport width 485px). Four new contacts per locale: two mailto:ceo@clubika.online and two https://t.me/daoqub; height 44px for all links, all fit horizontally within page. EN document scroll width 485px. Both original hero host/traveler links resolve to correct role-specific localized account entry. Four rendered hero/footer crops visually inspected.
- The first live RU verification exposed an inherited long headline overflow (x505 vs viewport client width 485). This did not originate in the contact links. The owner-authorized isolated correction is reported below.
- Clicking the real Telegram link opened exactly `https://t.me/daoqub`. Remote browser then returned 403 / Site Unavailable; account chat handshake could not be checked from this environment. No message sent. Email route checked by exact valid mailto URI without launching a mail draft.
- Pre-release Cloudflare Browser Rendering returned HTTP 429 quota; not retried. Browser viewport available in the test was 500×385; actual desktop-width visual verification is not claimed.

## Isolated RU title correction — verified

- [PR #2](https://github.com/crosspostly/dom-site/pull/2), merge `4af9317a9b8b744170423c707f439ba20872c6d3`, [Pages #51912998610](https://github.com/crosspostly/dom-site/actions/runs/51912998610): build, deploy and report-build-status all successful. Change only RU-specific title font clamp/wrap and RU stylesheet cache version. No locale content, CTA, scripts or contact destinations changed; 4/4 static scope checks and 2/2 exact branch readback.
- Reloaded actual Russian canonical URL in the same live viewport 500×385. Computed title font 38.5px, longest title word width 376.66px and right x392.66. Document scroll and client widths both 485px (no horizontal overflow); visually inspected title and contacts. All four contact links still 44px tall and correct; both original localized CTA destinations retained.
- Switched to English using its language link and awaited rendered footer: client width and scroll width 485px, all four contacts correct at 44px, actual account mode active and original host/traveler CTA routes unchanged. No actual wider viewport available; desktop visual inspection remains unverified, not a fabricated pass.
- Rollback for this separate correction: revert `4af9317a9b8b744170423c707f439ba20872c6d3` only.

Rollback: revert the scope of `60acb737ad6f85e00e5dd535249bca8e641695b4`; do not reset other repository changes or deploy unrelated projects.
