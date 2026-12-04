/*
 * Tech Specs
 * Renders a product's technical specifications from the PIM sheet (/pim/products.json, see
 * scripts/pim.js): attributes visible in PRODUCT_DETAIL, in sheet order, that have a value for
 * the product, except brand / product family / product type. Pages with this block don't show
 * the Product Details block's own Overview / Tech specs tabs.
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
import { loadPimSpecs, buildSpecsTable, DEFAULT_PIM_SOURCE } from '../../scripts/pim.js';

/** Same order as the product page: product-details `sku` row, `sku` metadata, then the URL. */
function pageSku() {
  const row = [...document.querySelectorAll('.product-details > div')]
    .find((r) => r.children[0]?.textContent.trim().toLowerCase() === 'sku');
  return row?.children[1]?.textContent.trim()
    || document.querySelector('.product-details')?.dataset.sku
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

export default async function decorate(block) {
  const config = readBlockConfig(block);
  block.textContent = '';
  const sku = config.sku || pageSku();
  const attributes = (config.attributes || '').split(',').map((c) => c.trim()).filter(Boolean);
  const { product, rows } = await loadPimSpecs(sku, {
    attributes,
    source: config.source || DEFAULT_PIM_SOURCE,
  });

  if (!product || !rows.length) {
    const section = block.closest('.section');
    block.closest('.tech-specs-wrapper')?.remove();
    if (section && !section.querySelector('.block, p, h1, h2, h3, h4, h5, h6, ul, ol, picture')) {
      hideTab(section);
    }
    return;
  }

  block.append(buildSpecsTable(rows, `${product.name || sku} tech specs`));
}
