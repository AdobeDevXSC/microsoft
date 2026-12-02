# Cyber Week Sale Page Build Plan

## Goal
Rebuild the Microsoft Store sale page (https://www.microsoft.com/en-us/store/b/sale?icid=black-friday-page_Feature_HOLFY27) as **`/deals/cyber-week`**, in the same Microsoft Store look as the Black Friday and Xbox pages.
- **Offer cards load live** from the commerce catalog, using the products you uploaded with the **`cyberweek`** attribute.
- **Offers that aren't catalog products** (for example Microsoft 365 or Game Pass offers) are left out and listed in the summary, as you chose.
- **Everything else is authored content**, built by an import script: hero, tabs, trade-in cards, gift-help links, legal text and so on.

## Decisions so far
- **Page path:** `/deals/cyber-week`.
- **Offer cards:** live from the catalog only. Each tab or category with no matching catalog products is dropped rather than filled with static cards.
- **Look:** reuse the `store-deals` template (light theme and 1152px column) from the Black Friday page.
- **Changes stay local:** work happens in the local workspace and preview. Committing, opening a PR and uploading to Document Authoring happen only when you ask.

## What needs to be checked first
- **The `cyberweek` attribute in the catalog.** The project's catalog files don't define it yet: they only have `black_friday_deal`, `deal_description` and `badge`. It was probably uploaded straight to the catalog or added on the shared main branch. I'll confirm:
  - its type (true/false or text)
  - that it can be used as a filter
  - which products carry it, and their categories
  - whether `deal_description`, `badge` and sale prices are set for them

  If it can't be used as a filter, I'll stop and tell you. The attribute would need to be marked filterable in the catalog, and the import scripts can't do that.
- **The latest main branch:** I'll pull it, in case the attribute or new products were added there.

## Block work
| Need | Plan |
|---|---|
| **Tabs** | **New `tabs` block** for general content (`tabs-media` only switches media panels). It lists the tab labels, and each following section tagged with a matching `tab` section setting becomes that tab's panel. Panels can then hold blocks, including live offer cards. It follows the accessible tabs pattern: arrow keys, roving focus, and a URL hash for the selected tab. |
| **Offer cards** | **Extend `product-carousel`** with an `offers` variant instead of writing a second catalog block: <ul><li>a card with the badge (from `deal_description`, or the "Save up to $…" fallback)</li><li>a large image, the name, and the sale price beside the struck-out original</li><li>one or two CTAs: **Shop now**, which opens the product page on this site, plus an optional **Buy on Microsoft Store** link from the product's store ID</li><li>a grid layout instead of a scrolling row</li></ul>New settings: `filter` rows, such as `cyberweek` set to `true`, in addition to `urlpath`, plus `cta` rows. |
| **Trade-in cards** | **`cards-content`**, with a new `trade-in` variant if the source layout differs from the "Why buy" cards. |
| **Gift-help links** | **New small `link-chips` block** for a row of rounded link buttons, which wraps on mobile. |
| Hero, "Why buy" cards, FAQ, legal text | Reuse `columns-media`, `cards-content (benefits)`, `accordion-faq` and the `legal` section style, adding variants only where the source differs. |

All new CSS follows the Document Authoring editor rules, which means no sibling selectors on text and an editor version for position-based selectors. The editor check, eslint and stylelint run on every changed file.

## Import
- A new import script, `tools/importer/import-sale-page.js`, with a URL list:
  - It maps each source tab or offer group to a category and filter, for example the Surface tab to `surface` plus `cyberweek`.
  - Each offer group becomes a `product-carousel (offers)` block.
  - Tabs and groups with no catalog match are skipped and logged.
- It writes `content/deals/cyber-week.plain.html` with the `store-deals` template, and runs with the standard importer.

## Checklist
- [ ] Pull the latest main and confirm the `cyberweek` attribute in the catalog: type, filterable, which products have it, their categories and deal fields
- [ ] Scrape and analyze the sale page: sections, tabs, offer cards, trade-in cards, gift-help links, legal text and design tokens
- [ ] Map each tab or offer group to a catalog category plus the `cyberweek` filter, and list any groups with no catalog products
- [ ] Build the `tabs` block, with panels built from tagged sections
- [ ] Extend `product-carousel` with filter, CTA and `offers` (grid) support, keeping the Black Friday carousels unchanged
- [ ] Build the `link-chips` block, and a `cards-content (trade-in)` variant if needed
- [ ] Write the sale page import script and import `/deals/cyber-week`
- [ ] Style everything to match the source (desktop 1280px and mobile 390px) and compare section by section
- [ ] Run the editor CSS check, eslint and stylelint on all changed files
- [ ] Recheck the Black Friday, Xbox Nano Controller and Surface Laptop Ultra pages for regressions
- [ ] Summarize what changed (local only), which offers were left out and anything still to do in the catalog

> Optional follow-up: point the Black Friday page's "Shop deals" link to `/deals/cyber-week` instead of microsoft.com. This is a content change, so I'll only make it if you want it.

> Execution requires Execute mode.
