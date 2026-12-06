# Product Details

Renders a product detail page from Adobe Commerce Optimizer with the `@dropins/storefront-pdp` drop-in.

## Authoring
Add an empty `Product Details` block to `/products/default`. In the site config, map the folder `/products/` to `/products/default`. Product URLs then follow `/products/{urlKey}/{sku}`, for example `/products/xbox-nano-controller/xbox-nano-controller`.

To pin a page to one product, add a `sku` row to the block:

| Product Details | |
|---|---|
| sku | xbox-nano-controller |

To show tech specs from the PIM sheet (`/pim/products.json`) instead of the catalog attributes, add a `specs` row set to `pim`. The tabs then use the microsoft.com folder-tab style, the same as a `Tabs (folder)` block:

| Product Details | |
|---|---|
| sku | xbox-wireless-controller |
| specs | pim |

The SKU is looked up in this order: the block's `sku` row, then `sku` page metadata, then the URL. Changing the `sku` row in the DA canvas (Experience Workspace) reloads the product without a preview or publish.

## Behaviour
- **Gallery on Microsoft Store pages (`store-pdp` template)**, as on microsoft.com: the buy box shows one static product image (164px, 120px on mobile) and an **Open gallery** button. The button opens a dialog with the product name, the image count and every image stacked in a scrolling column. Escape, the close button or a click on the backdrop closes it, and focus returns to the button. Other pages keep the drop-in's thumbnail carousel.
  - Drop-in gaps (storefront-pdp 3.3.2): `ProductGallery` has no gallery trigger outside its carousel, and its zoom overlay is a one-image carousel, so the button and dialog are block code fed by the `pdp/data` event (no extra catalog request). The drop-in also opens its zoom overlay when the main image is activated, even with `zoom: false`; on store pages the image opens the dialog instead.
  - Placeholders (optional): `OpenGallery`, `CloseGallery`, `GalleryImageCount` (`{0} images`), `GalleryImageCountOne` (`{0} image`).
- Shows the gallery, title, price, short description and options, then **Overview** (catalog description) and **Tech Specs** tabs. Tech Specs lists the product's catalog attributes, except merchandising flags such as `badge`, `cyberweek` and `featured_deal`.
- On Microsoft Store pages (`store-pdp` template) the tab bar sticks to the top while its tab content scrolls, as on microsoft.com. Once it's pinned, a row above the tabs shows the product name, price and Buy on Microsoft Store button (name hidden below 600px). A page-level `Tabs (folder)` block gets the same bar. Shared code: `scripts/store-sticky-tabs.js`.
- On pages with a **Tech Specs** block, the page's own Tabs (authored Overview, PIM Tech Specs) replace these tabs: the block shows only the buy box, without the catalog description or specs.
- No cart. **Buy on Microsoft Store** links to `https://www.microsoft.com/en-us/d/{urlKey}/{microsoft-store-product-id}`, built from the product's `externalIds`. The button is hidden if there's no store id.
- Writes JSON-LD and the OG/product meta tags.
- Unknown SKUs redirect to `/notfound`, except in DA's Experience Workspace, where the block stays empty.
