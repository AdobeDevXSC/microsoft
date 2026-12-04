/*
 * Tech Specs
 * Renders a product's technical specifications from the PIM sheet (/pim/products.json).
 *
 * The sheet is a multi-sheet JSON:
 *   - `products`: one row per product, keyed by `sku`, one column per attribute code
 *   - `attributes`: `code`, `label`, `dataType`, `visibleIn` (`;`-separated surfaces)
 * Rows are the attributes visible in PRODUCT_DETAIL, in sheet order, that have a value for
 * the product, except brand / product family / product type. `;`-separated values are listed
 * with commas. Pages with this block don't show the catalog attribute list in Product Details.
 *
 * Authoring (all rows optional):
 *   | sku        | xbox-nano-controller |  default: product-details `sku` row, `sku` metadata,
 *                                           then the last segment of /products/{urlKey}/{sku}
 *   | attributes | battery, connectivity |  attribute codes to show, in this order
 *   | source     | /pim/products.json   |  PIM sheet path
 *
 * Without data for the product the block removes itself and hides its tab (in a Tabs panel).
 */
import { readBlockConfig, getMetadata } from '../../scripts/aem.js';

const DEFAULT_SOURCE = '/pim/products.json';
const SURFACE = 'PRODUCT_DETAIL';
// catalog classification, not specs: left out unless listed in an `attributes` row
const NOT_SPECS = ['brand', 'product_family', 'product_type'];

const sheets = new Map();

/** Fetches a PIM sheet once per page. */
function loadSheet(source) {
  if (!sheets.has(source)) {
    sheets.set(source, fetch(source)
      .then((resp) => (resp.ok ? resp.json() : null))
      .catch(() => null));
  }
  return sheets.get(source);
}

/** Same order as the product page: product-details `sku` row, `sku` metadata, then the URL. */
function pageSku() {
  const row = [...document.querySelectorAll('.product-details > div')]
    .find((r) => r.children[0]?.textContent.trim().toLowerCase() === 'sku');
  return row?.children[1]?.textContent.trim()
    || getMetadata('sku')
    || window.location.pathname.match(/\/products\/[\w-]+\/([\w-]+)$/)?.[1];
}

/** Hides the Tabs tab that shows this block's section, selecting another tab if needed. */
function hideTab(section) {
  const tab = section && document.getElementById(section.getAttribute('aria-labelledby'));
  if (!tab || tab.getAttribute('role') !== 'tab') return;
  tab.hidden = true;
  if (tab.getAttribute('aria-selected') === 'true') {
    tab.parentElement.querySelector('[role="tab"]:not([hidden])')?.click();
  }
}

function formatValue(value) {
  return String(value)
    .split(';')
    .map((v) => v.trim())
    .filter(Boolean)
    .join(', ');
}

export default async function decorate(block) {
  const config = readBlockConfig(block);
  block.textContent = '';
  const sku = config.sku || pageSku();
  const source = config.source || DEFAULT_SOURCE;
  const sheet = sku ? await loadSheet(source) : null;
  const product = sheet?.products?.data?.find((p) => p.sku === sku);

  const attributes = sheet?.attributes?.data || [];
  const wanted = (config.attributes || '').split(',').map((c) => c.trim()).filter(Boolean);
  const rows = (wanted.length
    ? wanted.map((code) => attributes.find((a) => a.code === code) || { code, label: code })
    : attributes.filter((a) => !NOT_SPECS.includes(a.code)
      && (a.visibleIn || '').split(';').map((s) => s.trim()).includes(SURFACE)))
    .map((a) => ({ label: a.label || a.code, value: formatValue(product?.[a.code] ?? '') }))
    .filter((r) => r.value);

  if (!product || !rows.length) {
    const section = block.closest('.section');
    block.closest('.tech-specs-wrapper')?.remove();
    if (section && !section.querySelector('.block, p, h1, h2, h3, h4, h5, h6, ul, ol, picture')) {
      hideTab(section);
    }
    return;
  }

  const table = document.createElement('table');
  const caption = document.createElement('caption');
  caption.className = 'tech-specs-caption';
  caption.textContent = `${product.name || sku} tech specs`;
  const body = document.createElement('tbody');
  rows.forEach(({ label, value }) => {
    const tr = document.createElement('tr');
    const th = document.createElement('th');
    th.scope = 'row';
    th.textContent = label;
    const td = document.createElement('td');
    td.textContent = value;
    tr.append(th, td);
    body.append(tr);
  });
  table.append(caption, body);
  block.append(table);
}
