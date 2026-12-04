/*
 * Product Carousel
 * A row of live product cards for one catalog category (Adobe Commerce Optimizer),
 * Microsoft Store style: "Save up to" badge, linked name, sale + struck-out price, short text.
 *
 * Rows (any order; config rows are `key | value`):
 *   urlpath  | category path, e.g. surface or xbox/accessories
 *   filter   | attribute=value, e.g. cyberweek=true (repeatable)
 *   pagesize | how many products to show (optional, default 12)
 *   cta      | offers variant button label (optional, default "Shop now")
 *   any other row: header content - a heading and a "See all" link
 * At least one of urlpath / filter is required.
 *
 * Variants:
 *   (default) scrolling row of compact cards with "Showing X through Y" and arrows
 *   offers    grid of offer cards: deal tag, name, description, deal badge, price, button
 *             (source microsoft.com/en-us/store/b/sale)
 *
 * Attribute filters run in the catalog search. If the catalog rejects one because the
 * attribute isn't filterable yet, the block loads the category (or whole catalog) and filters
 * on the product attributes in the browser instead.
 *
 * Product data is fetched at runtime; nothing about the products is authored.
 * The block hides itself when nothing matches.
 */
import { CS_FETCH_GRAPHQL, getProductLink, label } from '../../scripts/commerce.js';

const CONFIG_KEYS = ['urlpath', 'pagesize', 'filter', 'cta'];
const FALLBACK_PAGE_SIZE = 100;
// attributes the catalog refused as search filters on this page (skip the failing request)
const unfilterable = new Set();

const QUERY = `query PRODUCT_CAROUSEL($filter: [SearchClauseInput!], $pageSize: Int) {
  productSearch(phrase: "", filter: $filter, page_size: $pageSize, current_page: 1,
    sort: [{ attribute: "position", direction: DESC }]) {
    total_count
    items {
      productView {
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
    }
  }
}`;

let instance = 0;

function readConfig(block) {
  const config = { filters: [] };
  const header = [];
  [...block.children].forEach((row) => {
    const [keyCell, valueCell] = row.children;
    const key = keyCell?.textContent.trim().toLowerCase();
    if (valueCell && CONFIG_KEYS.includes(key)) {
      const value = valueCell.textContent.trim();
      if (key === 'filter') {
        const [name, ...rest] = value.split(/\s*[=:]\s*/);
        if (name && rest.length) config.filters.push({ attribute: name.trim(), eq: rest.join('=').trim() });
      } else config[key] = value;
    } else header.push(...[...row.children].flatMap((cell) => [...cell.childNodes]));
  });
  return { config, header };
}

function attributesOf(product) {
  return Object.fromEntries((product.attributes || []).map((a) => [a.name, a.value]));
}

function formatPrice(amount) {
  if (amount?.value === undefined) return '';
  const locale = document.documentElement.lang || 'en-US';
  return new Intl.NumberFormat(locale, { style: 'currency', currency: amount.currency || 'USD' })
    .format(amount.value);
}

function priceOf(product) {
  const p = product.price || product.priceRange?.minimum;
  return { regular: p?.regular?.amount, final: p?.final?.amount, from: !product.price };
}

function plainText(html) {
  const div = document.createElement('div');
  div.innerHTML = html || '';
  return div.textContent.replace(/\s+/g, ' ').trim();
}

function imageUrl(product, width = 498, height = 410) {
  const img = product.images?.find((i) => i.roles?.includes('small_image')) || product.images?.[0];
  if (!img?.url) return null;
  const url = new URL(img.url, window.location.href);
  // Microsoft Scene7 CDN: fit the product inside a 2x box (default card image 249 x 205)
  url.searchParams.set('wid', String(width));
  url.searchParams.set('hei', String(height));
  url.searchParams.set('fit', 'constrain');
  url.searchParams.set('fmt', 'webp');
  return { src: url.toString(), alt: img.label || product.name };
}

function renderCard(product) {
  const li = document.createElement('li');
  li.className = 'product-carousel-card';
  const href = getProductLink(product.urlKey, product.sku);

  const media = document.createElement('div');
  media.className = 'product-carousel-image';
  const image = imageUrl(product);
  if (image) {
    const img = document.createElement('img');
    img.src = image.src;
    img.alt = '';
    img.loading = 'lazy';
    img.width = 249;
    img.height = 205;
    media.append(img);
  }

  const body = document.createElement('div');
  body.className = 'product-carousel-body';
  const { regular, final, from } = priceOf(product);
  const savings = regular && final ? regular.value - final.value : 0;
  if (savings >= 0.01) {
    const badge = document.createElement('span');
    badge.className = 'product-carousel-badge';
    badge.textContent = label('SaveUpTo', 'Save up to {0}', formatPrice({ value: savings, currency: final.currency }));
    body.append(badge);
  }

  const title = document.createElement('h3');
  const link = document.createElement('a');
  link.href = href;
  link.textContent = product.name;
  title.append(link);
  body.append(title);

  const price = document.createElement('p');
  price.className = 'product-carousel-price';
  const prefix = from ? label('FromPrefix', 'From ') : '';
  if (savings >= 0.01) {
    const sr = document.createElement('span');
    sr.className = 'product-carousel-sr';
    sr.textContent = label('OriginallyNow', 'Originally {0}, now {1}', `${prefix}${formatPrice(regular)}`, `${prefix}${formatPrice(final)}`);
    const visual = document.createElement('span');
    visual.setAttribute('aria-hidden', 'true');
    visual.innerHTML = `${prefix}<s>${formatPrice(regular)}</s> <strong>${formatPrice(final)}</strong>`;
    price.append(sr, visual);
  } else {
    price.innerHTML = `${prefix}<strong>${formatPrice(final || regular)}</strong>`;
  }
  body.append(price);

  const text = plainText(product.shortDescription);
  if (text) {
    const desc = document.createElement('p');
    desc.className = 'product-carousel-description';
    desc.textContent = text;
    body.append(desc);
  }

  li.append(media, body);
  return li;
}

function priceLine(product, savings) {
  const { regular, final } = priceOf(product);
  // configurable devices (Surface) start "From" their lowest configuration
  const prefix = attributesOf(product).configuration_options ? label('FromPrefix', 'From ') : '';
  const price = document.createElement('p');
  price.className = 'product-carousel-price';
  if (savings >= 0.01) {
    const sr = document.createElement('span');
    sr.className = 'product-carousel-sr';
    sr.textContent = label('OriginallyNow', 'Originally {0}, now {1}', `${prefix}${formatPrice(regular)}`, `${prefix}${formatPrice(final)}`);
    const visual = document.createElement('span');
    visual.setAttribute('aria-hidden', 'true');
    visual.innerHTML = `${prefix}<strong>${formatPrice(final)}</strong> <s>${formatPrice(regular)}</s>`;
    price.append(sr, visual);
  } else {
    price.innerHTML = `${prefix}<strong>${formatPrice(final || regular)}</strong>`;
  }
  return price;
}

function renderOfferCard(product, ctaLabel) {
  const li = document.createElement('li');
  li.className = 'product-carousel-card';
  const attrs = attributesOf(product);
  const href = getProductLink(product.urlKey, product.sku);

  const media = document.createElement('div');
  media.className = 'product-carousel-image';
  const image = imageUrl(product, 646, 364);
  if (image) {
    // the frame paints the grey panel; catalog shots on white blend into it (CSS multiply)
    const frame = document.createElement('span');
    frame.className = 'product-carousel-frame';
    const img = document.createElement('img');
    img.src = image.src;
    img.alt = '';
    img.loading = 'lazy';
    img.width = 323;
    img.height = 182;
    frame.append(img);
    media.append(frame);
  }

  const body = document.createElement('div');
  body.className = 'product-carousel-body';
  if (attrs.badge) {
    const tag = document.createElement('span');
    tag.className = 'product-carousel-tag';
    tag.textContent = attrs.badge;
    body.append(tag);
  }
  const title = document.createElement('h3');
  title.textContent = product.name;
  body.append(title);
  const text = plainText(product.shortDescription);
  if (text) {
    const desc = document.createElement('p');
    desc.className = 'product-carousel-description';
    desc.textContent = text;
    body.append(desc);
  }

  const offer = document.createElement('div');
  offer.className = 'product-carousel-offer';
  const { regular, final } = priceOf(product);
  const savings = regular && final ? regular.value - final.value : 0;
  const deal = attrs.deal_description
    || (savings >= 0.01 ? label('SaveUpTo', 'Save up to {0}', formatPrice({ value: savings, currency: final.currency })) : '');
  if (deal) {
    const badge = document.createElement('span');
    badge.className = 'product-carousel-badge';
    badge.textContent = deal;
    offer.append(badge);
  }
  offer.append(priceLine(product, savings));
  const action = document.createElement('p');
  action.className = 'button-wrapper';
  const button = document.createElement('a');
  button.className = 'button primary';
  button.href = href;
  button.textContent = ctaLabel;
  button.setAttribute('aria-label', `${ctaLabel}: ${product.name}`);
  action.append(button);
  offer.append(action);
  body.append(offer);

  li.append(media, body);
  return li;
}

async function search(filter, pageSize) {
  const { data, errors } = await CS_FETCH_GRAPHQL.fetchGraphQl(QUERY, {
    method: 'GET',
    variables: { filter, pageSize },
  });
  if (errors?.length) {
    const error = new Error(errors[0].message);
    error.attribute = errors[0].message.match(/Attribute '([^']+)' is not configured as filterable/)?.[1];
    throw error;
  }
  return (data?.productSearch?.items || []).map((i) => i.productView).filter(Boolean);
}

function applyFilters(products, filters) {
  return products.filter((p) => {
    const attrs = attributesOf(p);
    return filters.every((f) => {
      const value = attrs[f.attribute];
      const values = Array.isArray(value) ? value : [value];
      return values.some((v) => String(v).toLowerCase() === String(f.eq).toLowerCase());
    });
  });
}

async function fetchProducts({ urlpath, filters }, pageSize) {
  const base = [{ attribute: 'visibility', in: ['Search', 'Catalog, Search'] }];
  if (urlpath) base.unshift({ attribute: 'categoryPath', eq: urlpath });
  const serverSide = filters.filter((f) => !unfilterable.has(f.attribute));
  const clientSide = filters.filter((f) => unfilterable.has(f.attribute));
  try {
    const size = clientSide.length ? FALLBACK_PAGE_SIZE : pageSize;
    const products = await search([...base, ...serverSide], size);
    return clientSide.length ? applyFilters(products, clientSide).slice(0, pageSize) : products;
  } catch (e) {
    if (!e.attribute || !filters.some((f) => f.attribute === e.attribute)) throw e;
    unfilterable.add(e.attribute);
    // eslint-disable-next-line no-console
    console.info(`product-carousel: "${e.attribute}" is not filterable in the catalog yet; filtering in the browser`);
    return fetchProducts({ urlpath, filters }, pageSize);
  }
}

function setupScroller(block, track, status, total) {
  const button = (dir, text) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `product-carousel-${dir}`;
    b.setAttribute('aria-label', text);
    b.setAttribute('aria-controls', track.id);
    return b;
  };
  const prev = button('prev', label('PreviousProducts', 'Previous products'));
  const next = button('next', label('NextProducts', 'Next products'));
  const cards = () => [...track.children];

  const update = () => {
    const items = cards();
    if (!items.length) return;
    const viewport = track.getBoundingClientRect();
    const visible = items.filter((c) => {
      const r = c.getBoundingClientRect();
      return r.left >= viewport.left - 2 && r.right <= viewport.right + 2;
    });
    const first = items.indexOf(visible[0]) + 1;
    const last = items.indexOf(visible[visible.length - 1]) + 1;
    if (first > 0) status.textContent = label('ShowingItems', 'Showing {0} through {1} of {2} items', first, last, total);
    prev.disabled = track.scrollLeft <= 2;
    next.disabled = track.scrollLeft + track.clientWidth >= track.scrollWidth - 2;
    const scrollable = track.scrollWidth > track.clientWidth + 2;
    prev.hidden = !scrollable;
    next.hidden = !scrollable;
  };

  const page = (dir) => track.scrollBy({ left: dir * track.clientWidth, behavior: 'smooth' });
  prev.addEventListener('click', () => page(-1));
  next.addEventListener('click', () => page(1));
  track.addEventListener('scroll', () => window.requestAnimationFrame(update), { passive: true });
  new ResizeObserver(update).observe(track);
  block.querySelector('.product-carousel-viewport').append(prev, next);
  update();
}

export default async function decorate(block) {
  instance += 1;
  const { config, header } = readConfig(block);
  const pageSize = parseInt(config.pagesize, 10) || 12;

  const head = document.createElement('div');
  head.className = 'product-carousel-header';
  const heading = header.find((n) => n.nodeType === 1 && /^H[1-6]$/.test(n.tagName));
  const status = document.createElement('p');
  status.className = 'product-carousel-status';
  status.setAttribute('role', 'status');
  const links = document.createElement('p');
  links.className = 'product-carousel-links';
  header.forEach((n) => {
    if (n === heading) return;
    if (n.nodeType !== 1) return;
    n.querySelectorAll('a:any-link').forEach((a) => { a.className = 'store-cta'; links.append(a); });
  });
  if (heading) head.append(heading);
  const meta = document.createElement('div');
  meta.className = 'product-carousel-meta';
  meta.append(status, links);
  head.append(meta);

  const viewport = document.createElement('div');
  viewport.className = 'product-carousel-viewport';
  const track = document.createElement('ul');
  track.className = 'product-carousel-track';
  track.id = `product-carousel-${instance}`;
  track.tabIndex = 0;
  if (heading) {
    heading.id = heading.id || `${track.id}-heading`;
    block.setAttribute('aria-labelledby', heading.id);
    track.setAttribute('aria-labelledby', heading.id);
  }
  viewport.append(track);
  block.setAttribute('role', 'region');
  block.replaceChildren(head, viewport);

  if (!config.urlpath && !config.filters.length) {
    block.hidden = true;
    return;
  }

  const offers = block.classList.contains('offers');
  try {
    const products = await fetchProducts(config, pageSize);
    if (!products.length) { block.hidden = true; return; }
    if (offers) {
      track.removeAttribute('tabindex');
      track.append(...products.map((p) => renderOfferCard(p, config.cta || label('ShopNow', 'Shop now'))));
      status.textContent = `${products.length} deals`;
      return;
    }
    track.append(...products.map(renderCard));
    setupScroller(block, track, status, products.length);
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('Unable to load product carousel', e);
    block.hidden = true;
  }
}
