/*
 * PIM (fake product information sheet) helpers, shared by the Tech Specs and Product Details
 * blocks.
 *
 * The sheet (/pim/products.json, or /{locale}/pim/products.json under a locale folder such as
 * /es-mx/) is a multi-sheet JSON:
 *   - `products`: one row per product, keyed by `sku`, one column per attribute code
 *   - `attributes`: `code`, `label`, `dataType`, `visibleIn` (`;`-separated surfaces)
 */

const LOCALE = window.location.pathname.match(/^\/[a-z]{2}-[a-z]{2}(?=\/)/)?.[0] || '';
export const DEFAULT_PIM_SOURCE = `${LOCALE}/pim/products.json`;
const SURFACE = 'PRODUCT_DETAIL';
// catalog classification, not specs: left out unless listed explicitly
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

function formatValue(value) {
  return String(value)
    .split(';')
    .map((v) => v.trim())
    .filter(Boolean)
    .join(', ');
}

/**
 * Reads a product's spec rows from the PIM sheet: attributes visible in PRODUCT_DETAIL, in sheet
 * order, with a value for the product (brand / product family / product type left out), or the
 * listed attribute codes in that order. `;`-separated values are joined with commas.
 * @param {string} sku Product SKU
 * @param {object} [options]
 * @param {string[]} [options.attributes] Attribute codes to show, in order
 * @param {string} [options.source] Sheet path
 * @returns {Promise<{product: object|null, rows: {label: string, value: string}[]}>}
 */
export async function loadPimSpecs(sku, options = {}) {
  const { attributes: wanted = [], source = DEFAULT_PIM_SOURCE } = options;
  const sheet = sku ? await loadSheet(source) : null;
  const product = sheet?.products?.data?.find((p) => p.sku === sku) || null;
  if (!product) return { product: null, rows: [] };
  const attributes = sheet?.attributes?.data || [];
  const selected = wanted.length
    ? wanted.map((code) => attributes.find((a) => a.code === code) || { code, label: code })
    : attributes.filter((a) => !NOT_SPECS.includes(a.code)
      && (a.visibleIn || '').split(';').map((s) => s.trim()).includes(SURFACE));
  const rows = selected
    .map((a) => ({ label: a.label || a.code, value: formatValue(product[a.code] ?? '') }))
    .filter((r) => r.value);
  return { product, rows };
}

/**
 * Builds a spec table (`th` label, `td` value per row).
 * @param {{label: string, value: string}[]} rows Spec rows
 * @param {string} [caption] Visually hidden caption
 * @returns {HTMLTableElement}
 */
export function buildSpecsTable(rows, caption) {
  const table = document.createElement('table');
  if (caption) {
    const cap = document.createElement('caption');
    cap.className = 'pim-specs-caption';
    cap.textContent = caption;
    table.append(cap);
  }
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
  table.append(body);
  return table;
}
