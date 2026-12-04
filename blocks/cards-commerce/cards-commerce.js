/*
 * Cards (commerce)
 * Live product cards for hand-picked SKUs, rendered with the cards-content card design
 * (same markup and stylesheet, so both blocks always look the same).
 *
 * Authoring: one row per product, the cell holding the SKU. This is the "Commerce Card block"
 * format the Commerce Catalog authoring extension inserts. Product data (image, badge, name,
 * short description, price) loads at runtime from Adobe Commerce Optimizer; the button opens
 * the product page on this site.
 *
 * Variants are passed through to cards-content: `cards-commerce (benefits)`, `(two-up)` ...
 * With no layout variant the cards use the elevated `trade-in` look. Unknown SKUs are skipped;
 * the block hides itself if none load.
 */
import { loadCSS } from '../../scripts/aem.js';
import { CS_FETCH_GRAPHQL, getProductLink, label } from '../../scripts/commerce.js';

const LAYOUT_VARIANTS = ['benefits', 'trade-in'];

const QUERY = `query CARDS_COMMERCE($skus: [String]) {
  products(skus: $skus) {
    sku name urlKey shortDescription
    images(roles: ["small_image", "image"]) { url label roles }
    attributes(roles: []) { name value }
    ... on SimpleProductView {
      price { regular { amount { value currency } } final { amount { value currency } } }
    }
    ... on ComplexProductView {
      priceRange { minimum {
        regular { amount { value currency } } final { amount { value currency } }
      } }
    }
  }
}`;

function formatPrice(amount) {
  if (amount?.value === undefined) return '';
  const locale = document.documentElement.lang || 'en-US';
  return new Intl.NumberFormat(locale, { style: 'currency', currency: amount.currency || 'USD' })
    .format(amount.value);
}

function plainText(html) {
  const div = document.createElement('div');
  div.innerHTML = html || '';
  return div.textContent.replace(/\s+/g, ' ').trim();
}

function imageOf(product) {
  const img = product.images?.find((i) => i.roles?.includes('small_image')) || product.images?.[0];
  if (!img?.url) return null;
  const url = new URL(img.url, window.location.href);
  // Microsoft Scene7 CDN: fit inside a 2x 16:9 card image
  url.searchParams.set('wid', '760');
  url.searchParams.set('hei', '428');
  url.searchParams.set('fit', 'constrain');
  url.searchParams.set('fmt', 'webp');
  return url.toString();
}

function renderCard(product) {
  const attrs = Object.fromEntries((product.attributes || []).map((a) => [a.name, a.value]));
  const li = document.createElement('li');

  const media = document.createElement('div');
  media.className = 'cards-content-image';
  const src = imageOf(product);
  if (src) {
    // the frame paints a grey panel; catalog shots on white blend into it (CSS multiply)
    const frame = document.createElement('span');
    frame.className = 'cards-commerce-frame';
    const img = document.createElement('img');
    img.src = src;
    img.alt = '';
    img.loading = 'lazy';
    img.width = 380;
    img.height = 214;
    frame.append(img);
    media.append(frame);
  }

  const body = document.createElement('div');
  body.className = 'cards-content-body';
  if (attrs.badge) {
    const tag = document.createElement('span');
    tag.className = 'cards-content-tag';
    tag.textContent = attrs.badge;
    body.append(tag);
  }
  const title = document.createElement('h3');
  title.textContent = product.name;
  body.append(title);
  const text = plainText(product.shortDescription);
  if (text) {
    const p = document.createElement('p');
    p.textContent = text;
    body.append(p);
  }

  const p = product.price || product.priceRange?.minimum;
  const regular = p?.regular?.amount;
  const final = p?.final?.amount || regular;
  if (final) {
    const price = document.createElement('p');
    price.className = 'cards-commerce-price';
    const prefix = attrs.configuration_options ? label('FromPrefix', 'From ') : '';
    const onSale = regular && regular.value - final.value >= 0.01;
    if (attrs.deal_description || onSale) {
      const deal = document.createElement('span');
      deal.className = 'cards-commerce-deal';
      deal.textContent = attrs.deal_description
        || label('SaveUpTo', 'Save up to {0}', formatPrice({ value: regular.value - final.value, currency: final.currency }));
      price.append(deal, document.createElement('br'));
    }
    const now = document.createElement('strong');
    now.textContent = formatPrice(final);
    price.append(prefix, now);
    if (onSale) {
      const was = document.createElement('s');
      was.textContent = formatPrice(regular);
      const sr = document.createElement('span');
      sr.className = 'cards-commerce-sr';
      sr.textContent = label('OriginallySuffix', ', originally {0}', formatPrice(regular));
      price.append(' ', was, sr);
      was.setAttribute('aria-hidden', 'true');
    }
    body.append(price);
  }

  const action = document.createElement('p');
  action.className = 'button-wrapper';
  const button = document.createElement('a');
  button.className = 'button primary';
  button.href = getProductLink(product.urlKey, product.sku);
  const cta = label('ShopNow', 'Shop now');
  button.textContent = cta;
  button.setAttribute('aria-label', `${cta}: ${product.name}`);
  action.append(button);
  body.append(action);

  li.append(media, body);
  return li;
}

export default async function decorate(block) {
  const skus = [...block.children]
    .map((row) => row.textContent.trim())
    .filter(Boolean);

  // same look as cards-content: its stylesheet, its markup, its variant classes
  const cardsCss = loadCSS(`${window.hlx.codeBasePath}/blocks/cards-content/cards-content.css`);
  block.classList.add('cards-content');
  if (!LAYOUT_VARIANTS.some((v) => block.classList.contains(v))) block.classList.add('trade-in');

  const list = document.createElement('ul');
  list.className = 'cards-content-list';
  block.replaceChildren(list);

  if (!skus.length) { block.hidden = true; return; }
  try {
    const { data, errors } = await CS_FETCH_GRAPHQL.fetchGraphQl(QUERY, {
      method: 'GET',
      variables: { skus },
    });
    if (errors?.length) throw new Error(errors[0].message);
    const bySku = new Map((data?.products || []).filter(Boolean).map((p) => [p.sku, p]));
    // keep the authored order; skip SKUs the catalog doesn't know
    const products = skus.map((sku) => bySku.get(sku)).filter(Boolean);
    if (!products.length) { block.hidden = true; return; }
    list.append(...products.map(renderCard));
    await cardsCss;
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('Unable to load commerce cards', e);
    block.hidden = true;
  }
}
