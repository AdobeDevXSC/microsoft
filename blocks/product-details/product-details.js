import { events } from '@dropins/tools/event-bus.js';
import { initializers } from '@dropins/tools/initializer.js';
import { initialize, fetchProductData } from '@dropins/storefront-pdp/api.js';
import { render as pdpRendered } from '@dropins/storefront-pdp/render.js';
import ProductHeader from '@dropins/storefront-pdp/containers/ProductHeader.js';
import ProductPrice from '@dropins/storefront-pdp/containers/ProductPrice.js';
import ProductShortDescription from '@dropins/storefront-pdp/containers/ProductShortDescription.js';
import ProductOptions from '@dropins/storefront-pdp/containers/ProductOptions.js';
import ProductDescription from '@dropins/storefront-pdp/containers/ProductDescription.js';
import ProductGallery from '@dropins/storefront-pdp/containers/ProductGallery.js';

import {
  fetchPlaceholders,
  getMicrosoftStoreUrl,
  getOptionsUIDsFromUrl,
  getProductLink,
  getProductSku,
  setJsonLd,
} from '../../scripts/commerce.js';
import { IMAGES_SIZES } from '../../scripts/initializers/pdp.js';

function formatNumericAttributeValue(value) {
  const trimmed = String(value).trim();
  if (!/^[+-]?\d+(\.\d+)?$/.test(trimmed)) return value;
  return new Intl.NumberFormat(document.documentElement.lang).format(Number(trimmed));
}

function setMetaTag(attr, key, content) {
  if (!content) return;
  let meta = document.head.querySelector(`meta[${attr}="${key}"]`);
  if (!meta) {
    meta = document.createElement('meta');
    meta.setAttribute(attr, key);
    document.head.appendChild(meta);
  }
  meta.setAttribute('content', content);
}

function setProductSeo(product, storeUrl) {
  const {
    name, sku, urlKey, description, images, attributes, inStock,
  } = product;
  const amount = product.prices?.final?.minimumAmount ?? product.prices?.final?.amount
    ?? product.price?.final?.amount ?? product.priceRange?.minimum?.final?.amount;
  const brand = attributes?.find((attr) => attr.name === 'brand')?.value;
  const url = new URL(getProductLink(urlKey, sku), window.location).toString();
  // the drop-in strips the protocol from image URLs; crawlers need absolute ones
  const image = images?.[0]?.url && new URL(images[0].url, 'https://x').toString();

  setJsonLd({
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': url,
    url,
    name,
    sku,
    productID: sku,
    description,
    image,
    ...(brand && { brand: { '@type': 'Brand', name: brand } }),
    offers: [{
      '@type': 'Offer',
      price: amount?.value,
      priceCurrency: amount?.currency,
      availability: inStock === false ? 'https://schema.org/OutOfStock' : 'https://schema.org/InStock',
      ...(storeUrl && { url: storeUrl }),
    }],
  }, 'product');

  document.title = product.metaTitle || name;
  setMetaTag('name', 'description', product.metaDescription);
  setMetaTag('property', 'og:type', 'product');
  setMetaTag('property', 'og:title', product.metaTitle || name);
  setMetaTag('property', 'og:description', product.metaDescription || product.shortDescription);
  setMetaTag('property', 'og:url', window.location.href);
  setMetaTag('property', 'og:image', image);
}

// Merchandising flags and taxonomy are catalog attributes but not specifications.
const NON_SPEC_ATTRIBUTES = [
  'badge', 'black_friday_deal', 'cyberweek', 'featured_deal', 'deal_description',
  'configuration_options', 'price', 'product_family', 'product_type',
];

const mounted = [];
let renderCount = 0;

function readBlockSku(block) {
  const row = [...block.children]
    .find((r) => r.children[0]?.textContent.trim().toLowerCase() === 'sku');
  return row?.children[1]?.textContent.trim();
}

/**
 * Returns the product for `sku`. The PDP initializer loads the page's product once per page
 * load; when the block is re-decorated with another SKU (e.g. edited in the DA canvas), the
 * drop-in is re-initialized so every container switches to the new product.
 */
async function loadProduct(sku) {
  const current = events.lastPayload('pdp/data');
  if (!sku || current?.sku?.toLowerCase() === sku.toLowerCase()) {
    return current?.sku ? current : null;
  }

  const product = await fetchProductData(sku, { skipTransform: true });
  if (!product?.sku) return null;

  await initializers.mountImmediately(initialize, {
    ...initialize.config.getConfig(),
    sku,
    optionsUIDs: getOptionsUIDsFromUrl(),
    models: { ProductDetails: { initialData: { ...product } } },
  });
  return events.lastPayload('pdp/data');
}

function renderSpecs(product, $specs, $tab) {
  const rows = (product?.attributes || [])
    .filter(({ id, value }) => id && !id.startsWith('ac_') && !NON_SPEC_ATTRIBUTES.includes(id)
      && value !== undefined && value !== null && String(value).trim() !== '')
    .map(({ id, label, value }) => {
      const tr = document.createElement('tr');
      const th = document.createElement('th');
      th.scope = 'row';
      th.textContent = label || id;
      const td = document.createElement('td');
      td.textContent = Array.isArray(value)
        ? value.join(', ')
        : formatNumericAttributeValue(value);
      tr.append(th, td);
      return tr;
    });

  $tab.hidden = !rows.length;
  if (!rows.length) {
    $specs.replaceChildren();
    return;
  }
  const table = document.createElement('table');
  table.className = 'product-details__specs-table';
  const tbody = document.createElement('tbody');
  tbody.append(...rows);
  table.append(tbody);
  $specs.replaceChildren(table);
}

function decorateTabs(container) {
  const tabs = [...container.querySelectorAll('[role="tab"]')];
  const select = (tab, focus) => {
    tabs.forEach((t) => {
      const selected = t === tab;
      t.setAttribute('aria-selected', selected);
      t.tabIndex = selected ? 0 : -1;
      container.querySelector(`#${t.getAttribute('aria-controls')}`).hidden = !selected;
    });
    if (focus) tab.focus();
  };

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => select(tab));
    tab.addEventListener('keydown', (e) => {
      const visible = tabs.filter((t) => !t.hidden);
      const i = visible.indexOf(tab);
      const next = {
        ArrowRight: visible[(i + 1) % visible.length],
        ArrowLeft: visible[(i - 1 + visible.length) % visible.length],
        Home: visible[0],
        End: visible[visible.length - 1],
      }[e.key];
      if (!next) return;
      e.preventDefault();
      select(next, true);
    });
  });
}

export default async function decorate(block) {
  renderCount += 1;
  const renderId = renderCount;
  const sku = readBlockSku(block) || block.dataset.sku || getProductSku();
  if (sku) block.dataset.sku = sku;

  const [product, labels] = await Promise.all([loadProduct(sku), fetchPlaceholders()]);
  // a newer decoration (e.g. another canvas edit) has taken over
  if (renderId !== renderCount) return;

  const overviewLabel = labels.Custom?.Overview || 'Overview';
  const specsLabel = labels.Custom?.TechSpecs || 'Tech specs';

  const fragment = document.createRange().createContextualFragment(`
    <div class="product-details__wrapper">
      <div class="product-details__gallery"></div>
      <div class="product-details__summary">
        <div class="product-details__header"></div>
        <div class="product-details__price"></div>
        <div class="product-details__short-description"></div>
        <div class="product-details__options"></div>
        <div class="product-details__buttons"></div>
      </div>
    </div>
    <div class="product-details__tabs">
      <div class="product-details__tablist" role="tablist">
        <button type="button" role="tab" id="product-details-tab-overview"
          aria-controls="product-details-panel-overview" aria-selected="true">${overviewLabel}</button>
        <button type="button" role="tab" id="product-details-tab-specs"
          aria-controls="product-details-panel-specs" aria-selected="false" tabindex="-1">${specsLabel}</button>
      </div>
      <div class="product-details__panel" role="tabpanel" id="product-details-panel-overview"
        aria-labelledby="product-details-tab-overview" tabindex="0">
        <div class="product-details__description"></div>
      </div>
      <div class="product-details__panel" role="tabpanel" id="product-details-panel-specs"
        aria-labelledby="product-details-tab-specs" tabindex="0" hidden>
        <div class="product-details__specs"></div>
      </div>
    </div>
  `);

  const $gallery = fragment.querySelector('.product-details__gallery');
  const $header = fragment.querySelector('.product-details__header');
  const $price = fragment.querySelector('.product-details__price');
  const $shortDescription = fragment.querySelector('.product-details__short-description');
  const $options = fragment.querySelector('.product-details__options');
  const $buttons = fragment.querySelector('.product-details__buttons');
  const $description = fragment.querySelector('.product-details__description');
  const $specs = fragment.querySelector('.product-details__specs');
  const $specsTab = fragment.querySelector('#product-details-tab-specs');
  const $tabs = fragment.querySelector('.product-details__tabs');

  // containers from a previous decoration still listen for pdp/data
  mounted.splice(0).forEach((instance) => instance?.remove?.());

  // pages with a Tech Specs block have page-level Overview (authored) / Tech Specs (PIM) tabs,
  // which replace the block's own description and catalog-spec tabs
  const hasTechSpecs = !!document.querySelector('main .tech-specs');
  if (hasTechSpecs) $tabs.remove();
  else decorateTabs($tabs);
  block.replaceChildren(fragment);

  if (!product) {
    $tabs.hidden = true;
    return;
  }

  const instances = await Promise.all([
    pdpRendered.render(ProductGallery, {
      controls: 'thumbnailsColumn',
      arrows: true,
      peak: false,
      gap: 'small',
      loop: false,
      imageParams: { ...IMAGES_SIZES },
    })($gallery),
    pdpRendered.render(ProductHeader, {})($header),
    pdpRendered.render(ProductPrice, {})($price),
    pdpRendered.render(ProductShortDescription, {})($shortDescription),
    pdpRendered.render(ProductOptions, { hideSelectedValue: false })($options),
    hasTechSpecs ? null : pdpRendered.render(ProductDescription, {})($description),
  ]);
  mounted.push(...instances);

  if (!hasTechSpecs) {
    const specs = events.on('pdp/data', (data) => renderSpecs(data, $specs, $specsTab), { eager: true });
    mounted.push({ remove: () => specs?.off() });
  }

  const storeUrl = await getMicrosoftStoreUrl(product.sku);
  if (renderId !== renderCount) return;
  if (storeUrl) {
    const buy = document.createElement('a');
    buy.className = 'button primary product-details__buy';
    buy.href = storeUrl;
    buy.target = '_blank';
    buy.rel = 'noopener';
    buy.textContent = labels.Custom?.BuyOnMicrosoftStore || 'Buy on Microsoft Store';
    $buttons.append(buy);
  }

  const seo = events.on('aem/lcp', () => setProductSeo(product, storeUrl), { eager: true });
  mounted.push({ remove: () => seo?.off() });
}
