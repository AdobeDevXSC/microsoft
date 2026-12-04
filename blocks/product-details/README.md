# Product Details

Renders a product detail page from Adobe Commerce Optimizer with the `@dropins/storefront-pdp` drop-in.

## Authoring
Add an empty `Product Details` block to `/products/default`. In the site config, map the folder `/products/` to `/products/default`. Product URLs then follow `/products/{urlKey}/{sku}`, for example `/products/xbox-nano-controller/xbox-nano-controller`.

To pin a page to one product, add a `sku` row to the block:

| Product Details | |
|---|---|
| sku | xbox-nano-controller |

The SKU is looked up in this order: the block's `sku` row, then `sku` page metadata, then the URL. Changing the `sku` row in the DA canvas (Experience Workspace) reloads the product without a preview or publish.

## Behaviour
- Shows the gallery, title, price, short description and options, then **Overview** (catalog description) and **Tech specs** tabs. Tech specs lists the product's catalog attributes, except merchandising flags such as `badge`, `cyberweek` and `featured_deal`.
- On pages with a **Tech Specs** block, the page's own Tabs (authored Overview, PIM Tech Specs) replace these tabs: the block shows only the buy box, without the catalog description or specs.
- No cart. **Buy on Microsoft Store** links to `https://www.microsoft.com/en-us/d/{urlKey}/{microsoft-store-product-id}`, built from the product's `externalIds`. The button is hidden if there's no store id.
- Writes JSON-LD and the OG/product meta tags.
- Unknown SKUs redirect to `/notfound`.
