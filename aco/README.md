# ACO catalog ingestion

Loads Microsoft Store product data from `data/` into Adobe Commerce Optimizer (ACO) using the
[Commerce Optimizer SDK](https://github.com/adobe-commerce/aco-ts-sdk). Based on
[aco-sample-catalog-data-ingestion](https://github.com/adobe-commerce/aco-sample-catalog-data-ingestion).

This folder is excluded from the EDS site via `.hlxignore`.

## Data

One folder per source locale: `data/en-US/` (US store, base) and `data/es-MX/` (Mexico). Each has:

| File | Contents |
|---|---|
| `metadata.json` | Product attribute definitions (must exist before products reference them) |
| `categories.json` | Category tree: `xbox/accessories/controllers`, `surface/{laptops,2-in-1,business}`, `deals/black-friday` |
| `products.json` | Products |
| `pricebooks.json` | Price books: `main` (USD) in `en-US/`, `mx` (MXN) in `es-MX/` |
| `prices.json` | Prices per SKU per price book; sale prices are `discounts` (`price` is the final sale price, despite the SDK docs saying "amount off") |

The storefront picks the locale and price book with the `ac-source-locale` and `ac-price-book-id`
headers (`config.json` in the site root, overridden for `/es-mx/`). The same catalog view serves both.

### Mexico (es-MX)

Microsoft doesn't sell these devices online in Mexico (there are no `microsoft.com/es-mx` product
pages), so the Mexico data is derived from the US data:

- **Text:** names, descriptions, meta tags, image alt text, attribute values, attribute labels and
  category names are translated to Mexican Spanish. Controller copy follows xbox.com/es-MX.
- **Prices:** USD × 19.68 (USD→MXN on 2026-12-04) × 1.16 (16% IVA, since Mexican prices include
  tax), rounded up to end in 99, e.g. $64.99 → $1,499. `deal_description` amounts are recalculated
  in MXN.
- **Buy links:** each product has a `buy-url` external ID pointing to the retailer finder
  (xbox.com/es-MX/where-to-buy for XBOX, microsoft.com/es-mx/surface/worldwide for Surface),
  which the storefront uses instead of a Microsoft Store product page.

### Black Friday deals

Products from the [Microsoft Store sale page](https://www.microsoft.com/en-us/store/b/sale) are flagged with:

- `black_friday_deal` (BOOLEAN, filterable) set to `true`
- `deal_description`, the deal text, e.g. "Save up to $700"
- `badge` set to "Black Friday"
- the `deals/black-friday` route
- a `black_friday_2026` discount on the `main` price book, when the store showed a lower current price

### Cyber Week deals

Products on the sale page during Cyber Week (plus the discounted controllers in its linked XBOX
controllers collection) are flagged with:

- `cyberweek` (BOOLEAN, filterable) set to `true`
- `badge` set to "Cyber Week" and `deal_description` matching the store's offer text
- a `cyber_week_2026` discount on the `main` price book, when the store showed a lower current price
- `featured_deal` (BOOLEAN, filterable) set to `true` on the products in the sale page's
  "All deals" tab, so that tab can filter on `featured_deal=true` instead of `cyberweek=true`

Configurable devices (Surface) are loaded as one product at the lowest "from" configuration. Its
store SKU ID is in `externalIds`, and the available options are in `configuration_options`.

## Credentials

| Variable | Where to get it |
|---|---|
| `TENANT_ID`, `REGION`, `ENVIRONMENT` | [Experience Cloud](https://experience.adobe.com/) > Commerce > Commerce Cloud Manager > info icon next to the instance. The catalog endpoint is `https://{REGION}-{ENVIRONMENT}.api.commerce.adobe.com/{TENANT_ID}/v1/catalog`. |
| `CLIENT_ID`, `CLIENT_SECRET` | [Adobe Developer Console](https://developer.adobe.com/console) > create a project > add the **Adobe Commerce Optimizer Ingestion** API with the **Default - Cloud Manager** profile > **OAuth Server-to-Server** credential. Requires developer or system admin access to the ACO project. |

```shell
cp .env.dist .env   # then fill in the values; .env is git-ignored
```

## Run

Requires Node.js 20.14+.

```shell
cd aco
npm install
npm run ingest   # create metadata, categories, products, price books, prices
npm run reset    # delete only the entities defined in data/ (all locales)
npm run pim      # sync the PIM sheet to ACO (see below); add -- --dry-run to preview
```

Ingestion is asynchronous: a `200` response with `acceptedCount` means the items were queued.
Verify in the ACO UI or via the Merchandising GraphQL API. Next step after ingesting is to create a
catalog view and policies in ACO that use the `main` price book.

## PIM sheet

A DA sheet at [`/pim/products`](https://da.live/sheet#/adobedevxsc/microsoft/pim/products) stands in
for a PIM. It's served at `https://main--microsoft--adobedevxsc.aem.page/pim/products.json` (set
`PIM_URL` to use another) and is `noindex` via the root `metadata` sheet.

| Tab | Contents |
|---|---|
| `attributes` | One row per PIM-owned attribute: `code`, `label`, `dataType` (`TEXT`, `DECIMAL`, ...), `visibleIn` and `filterable` |
| `products` | One row per SKU: `sku`, `name`, `shortDescription`, then one column per attribute code. Separate multiple values with `;` |

To change product information:

1. Edit the sheet in DA and preview it.
2. Run `npm run pim`. It merges the sheet over `data/en-US/`, sends the attribute metadata and the
   changed products to ACO, and saves the result to `data/en-US/` so `npm run ingest` keeps the edits.

To add an attribute, add a row to `attributes` and a column with the same code to `products`. An
empty cell removes that attribute from the product. Merchandising attributes (deals, badges) and
SKUs that aren't in `data/en-US/products.json` aren't managed by the sheet. The product-details block
shows PIM attributes in its Tech specs tab after ACO finishes indexing.
