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
import { loadPimSpecs, buildSpecsTable } from '../../scripts/pim.js';
import initStickyTabs from '../../scripts/store-sticky-tabs.js';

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

function readBlockRow(block, key) {
  const row = [...block.children]
    .find((r) => r.children[0]?.textContent.trim().toLowerCase() === key);
  return row?.children[1]?.textContent.trim();
}

const readBlockSku = (block) => readBlockRow(block, 'sku');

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

/** `specs | pim`: Tech specs from the PIM sheet (scripts/pim.js) instead of the catalog. */
async function renderPimSpecs(product, $specs, $tab) {
  const { rows } = await loadPimSpecs(product?.sku);
  $tab.hidden = !rows.length;
  if (!rows.length) {
    $specs.replaceChildren();
    return;
  }
  const table = buildSpecsTable(rows, `${product.name || product.sku} tech specs`);
  table.className = 'product-details__specs-table product-details__specs-table--pim';
  $specs.replaceChildren(table);
}

function decorateTabs(container, onSelect) {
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
    tab.addEventListener('click', () => {
      select(tab);
      onSelect?.();
    });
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

/** Dynamic Media images take a width; other hosts are used as they are. */
function sizedImageUrl(url, width) {
  if (!/dynmedia|scene7/.test(url)) return url;
  return `${url}${url.includes('?') ? '&' : '?'}wid=${width}&qlt=90`;
}

/**
 * Store buy-box gallery (microsoft.com PDP): the drop-in shows one static image; an
 * "Open gallery" button opens a dialog with every product image stacked in a scrolling column.
 * gap: ProductGallery 3.3.2 has no gallery trigger outside the carousel, and its zoom overlay
 * is a single-image carousel, not a stacked list (see migration-work/dropin-mapping.md).
 * @param {Element} $gallery Gallery container (trigger and dialog go in its media column)
 * @param {object} labels Placeholders
 * @returns {{update: Function, remove: Function}}
 */
function buildStoreGallery($gallery, labels) {
  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.className = 'product-details__gallery-open';
  trigger.textContent = labels.Custom?.OpenGallery || 'Open gallery';
  trigger.hidden = true;

  const dialog = document.createElement('dialog');
  dialog.className = 'product-details__gallery-dialog';
  dialog.setAttribute('aria-labelledby', 'product-details-gallery-title');
  dialog.innerHTML = `
    <div class="product-details__gallery-dialog-header">
      <h2 id="product-details-gallery-title" class="product-details__gallery-dialog-title"></h2>
      <p class="product-details__gallery-dialog-count"></p>
    </div>
    <button type="button" class="product-details__gallery-dialog-close"></button>
    <ul class="product-details__gallery-dialog-list"></ul>`;
  const close = dialog.querySelector('.product-details__gallery-dialog-close');
  const closeLabel = labels.Custom?.CloseGallery || 'Close gallery window';
  close.setAttribute('aria-label', closeLabel);
  close.title = closeLabel;

  trigger.addEventListener('click', () => dialog.showModal());
  // gap: ProductGallery 3.3.2 opens its zoom overlay when the main image is activated, even with
  // `zoom: false`; on the store buy box the image opens this gallery instead (capture phase on
  // the block's own media column, so the drop-in's handler doesn't run)
  const openFromImage = (e) => {
    if (!e.target.closest?.('.pdp-carousel__slide img')) return;
    if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    e.stopPropagation();
    if (!trigger.hidden) dialog.showModal();
  };
  $gallery.addEventListener('click', openFromImage, true);
  $gallery.addEventListener('keydown', openFromImage, true);
  close.addEventListener('click', () => dialog.close());
  // a click on the backdrop lands on the dialog element itself
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => trigger.focus());

  // beside the drop-in container, not inside it (the container owns its own markup)
  $gallery.parentElement.append(trigger, dialog);

  const update = (product) => {
    const images = (product?.images || []).filter((img) => img?.url);
    trigger.hidden = !images.length;
    if (dialog.open && !images.length) dialog.close();
    dialog.querySelector('.product-details__gallery-dialog-title').textContent = product?.name || '';
    const count = images.length === 1
      ? labels.Custom?.GalleryImageCountOne || '{0} image'
      : labels.Custom?.GalleryImageCount || '{0} images';
    dialog.querySelector('.product-details__gallery-dialog-count').textContent = count.replace('{0}', images.length);
    dialog.querySelector('.product-details__gallery-dialog-list').replaceChildren(...images.map((img) => {
      const li = document.createElement('li');
      const el = document.createElement('img');
      el.src = sizedImageUrl(img.url, 1200);
      el.alt = img.label || product?.name || '';
      el.loading = 'lazy';
      el.width = 1166;
      el.height = 656;
      li.append(el);
      return li;
    }));
  };
  return {
    update,
    remove: () => {
      if (dialog.open) dialog.close();
      $gallery.removeEventListener('click', openFromImage, true);
      $gallery.removeEventListener('keydown', openFromImage, true);
      trigger.remove();
      dialog.remove();
    },
  };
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
  const specsLabel = labels.Custom?.TechSpecs || 'Tech Specs';

  const fragment = document.createRange().createContextualFragment(`
    <div class="product-details__wrapper">
      <div class="product-details__media">
        <div class="product-details__gallery"></div>
      </div>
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
  // `specs | pim`: catalog description + PIM specs, in microsoft.com folder tabs
  const pimSpecs = readBlockRow(block, 'specs')?.toLowerCase() === 'pim';
  // store product pages: the tab list sticks to the top with the product summary
  // (microsoft.com sticky tab bar, scripts/store-sticky-tabs.js)
  let sticky = null;
  if (hasTechSpecs) $tabs.remove();
  else decorateTabs($tabs, () => sticky?.scrollToStart());
  if (pimSpecs) $tabs.classList.add('product-details__tabs--pim');
  block.replaceChildren(fragment);
  if (!hasTechSpecs && document.body.classList.contains('store-pdp')) {
    const $tablist = $tabs.querySelector('.product-details__tablist');
    const $bar = document.createElement('div');
    $bar.className = 'product-details__sticky';
    $tablist.before($bar);
    $bar.append($tablist);
    sticky = initStickyTabs({ sticky: $bar, host: $bar, productBlock: block });
  }

  if (!product) {
    $tabs.hidden = true;
    return;
  }

  // Microsoft Store product pages: one static buy-box image (270px source image in a 164px box)
  // plus an "Open gallery" dialog; other pages keep the thumbnail carousel
  const storeGallery = document.body.classList.contains('store-pdp');
  const galleryConfig = storeGallery
    ? {
      controls: null,
      arrows: false,
      peak: false,
      gap: null,
      loop: false,
      zoom: false,
      imageParams: { width: 270, height: 270 },
    }
    : {
      controls: 'thumbnailsColumn',
      arrows: true,
      peak: false,
      gap: 'small',
      loop: false,
      imageParams: { ...IMAGES_SIZES },
    };

  const instances = await Promise.all([
    pdpRendered.render(ProductGallery, galleryConfig)($gallery),
    pdpRendered.render(ProductHeader, {})($header),
    pdpRendered.render(ProductPrice, {})($price),
    pdpRendered.render(ProductShortDescription, {})($shortDescription),
    pdpRendered.render(ProductOptions, { hideSelectedValue: false })($options),
    hasTechSpecs ? null : pdpRendered.render(ProductDescription, {})($description),
  ]);
  mounted.push(...instances);

  if (storeGallery) {
    const gallery = buildStoreGallery($gallery, labels);
    const galleryData = events.on('pdp/data', (data) => gallery.update(data), { eager: true });
    mounted.push({ remove: () => { galleryData?.off(); gallery.remove(); } });
  }

  if (!hasTechSpecs) {
    const render = pimSpecs ? renderPimSpecs : renderSpecs;
    const specs = events.on('pdp/data', (data) => render(data, $specs, $specsTab), { eager: true });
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
