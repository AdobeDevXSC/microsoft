/* eslint-disable no-console */
// Syncs the "fake PIM" DA sheet (/pim/products) into ACO.
// The `attributes` tab defines PIM-owned attributes; the `products` tab has one row per SKU and one
// column per attribute code. Multiple values go in one cell, separated by ";".
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createAcoClient, readData, sendInBatches } from './utils.js';

const dirname = path.dirname(fileURLToPath(import.meta.url));
const PIM_URL = process.env.PIM_URL || 'https://main--microsoft--adobedevxsc.aem.page/pim/products.json';
const DRY_RUN = process.argv.includes('--dry-run');
const PRODUCT_FIELDS = ['name', 'shortDescription'];

const split = (cell) => String(cell ?? '').split(';').map((v) => v.trim()).filter(Boolean);
const writeData = (file, data) => fs.writeFileSync(path.join(dirname, 'data', file), `${JSON.stringify(data, null, 2)}\n`);

const response = await fetch(PIM_URL, { cache: 'no-store' });
if (!response.ok) throw new Error(`Failed to fetch ${PIM_URL}: ${response.status}`);
const pim = await response.json();
if (!pim.products?.data || !pim.attributes?.data) {
  throw new Error(`${PIM_URL} must be a multi-sheet with "products" and "attributes" tabs`);
}

// Attribute definitions: sheet values win, other ACO fields come from the existing metadata.
const metadata = readData('en-US/metadata.json');
const pimMetadata = pim.attributes.data.filter((row) => row.code?.trim()).map((row) => {
  const code = row.code.trim();
  const existing = metadata.find((m) => m.code === code) || {
    code,
    source: { locale: 'en-US' },
    sortable: false,
    searchable: false,
    searchWeight: 1,
    searchTypes: [],
  };
  return {
    ...existing,
    label: row.label || existing.label || code,
    dataType: row.dataType || existing.dataType || 'TEXT',
    visibleIn: split(row.visibleIn).length ? split(row.visibleIn) : existing.visibleIn || ['PRODUCT_DETAIL'],
    filterable: row.filterable ? String(row.filterable).toLowerCase() === 'true' : !!existing.filterable,
  };
});
const pimCodes = new Set(pimMetadata.map((m) => m.code));

const columns = Object.keys(pim.products.data[0] || {});
columns.filter((c) => c !== 'sku' && !PRODUCT_FIELDS.includes(c) && !pimCodes.has(c))
  .forEach((c) => console.warn(`Column "${c}" has no row in the attributes tab; ignored.`));

// Merge sheet rows over the product data; non-PIM attributes (deals, badges...) are kept as is.
const products = readData('en-US/products.json');
const changed = [];
pim.products.data.forEach((row) => {
  const sku = row.sku?.trim();
  if (!sku) return;
  const product = products.find((p) => p.sku === sku);
  if (!product) {
    console.warn(`SKU "${sku}" is not in data/en-US/products.json (needs images, routes...); skipped.`);
    return;
  }
  const before = JSON.stringify(product);
  PRODUCT_FIELDS.forEach((field) => { if (row[field]) product[field] = row[field]; });
  const values = Object.fromEntries(pimMetadata.map(({ code, dataType }) => {
    const v = split(row[code]);
    if (dataType === 'DECIMAL' && v.some((n) => Number.isNaN(Number(n)))) {
      console.warn(`${sku}: ${code} must be numeric, got "${row[code]}"`);
    }
    return [code, v];
  }).filter(([, v]) => v.length));
  // Update in place to keep attribute order; drop PIM attributes whose cell is now empty.
  product.attributes = [
    ...product.attributes
      .filter((a) => !pimCodes.has(a.code) || values[a.code])
      .map((a) => (values[a.code] ? { code: a.code, values: values[a.code] } : a)),
    ...Object.keys(values)
      .filter((code) => !product.attributes.some((a) => a.code === code))
      .map((code) => ({ code, values: values[code] })),
  ];
  if (JSON.stringify(product) !== before) changed.push(product);
});

console.info(`PIM: ${pim.products.data.length} rows, ${pimMetadata.length} attributes, ${changed.length} products changed`);
changed.forEach((p) => console.info(`  ${p.sku}`));

if (DRY_RUN) {
  console.info('Dry run: nothing sent or saved.');
} else {
  const client = createAcoClient();
  const metadataOk = await sendInBatches('Metadata', pimMetadata, (b) => client.createProductMetadata(b));
  const productsOk = !changed.length || await sendInBatches('Products', changed, (b) => client.createProducts(b));
  // Keep data/en-US/ in sync so `npm run ingest` doesn't revert PIM edits.
  writeData('en-US/metadata.json', [
    ...metadata.map((m) => pimMetadata.find((p) => p.code === m.code) || m),
    ...pimMetadata.filter((p) => !metadata.some((m) => m.code === p.code)),
  ]);
  writeData('en-US/products.json', products);
  process.exitCode = metadataOk && productsOk ? 0 : 1;
}
