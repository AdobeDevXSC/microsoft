/*
 * Product Carousel
 * A row of live product cards for one catalog category (Adobe Commerce Optimizer),
 * Microsoft Store style: "Save up to" badge, linked name, sale + struck-out price, short text.
 *
 * Rows (any order; config rows are `key | value`):
 *   urlpath  | category path, e.g. surface or xbox/accessories (required)
 *   pagesize | how many products to load (optional, default 12)
 *   any other row: header content - a heading and a "See all" link
 *
 * Product data is fetched at runtime; nothing about the products is authored.
 * The block hides itself when the category returns no products.
 */
import { CS_FETCH_GRAPHQL, getProductLink } from '../../scripts/commerce.js';

const CONFIG_KEYS = ['urlpath', 'pagesize'];

const QUERY = `query PRODUCT_CAROUSEL($filter: [SearchClauseInput!], $pageSize: Int) {
  productSearch(phrase: "", filter: $filter, page_size: $pageSize, current_page: 1,
    sort: [{ attribute: "position", direction: DESC }]) {
    total_count
    items {
      productView {
        sku name urlKey shortDescription
        images(roles: ["small_image", "image"]) { url label roles }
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
  const config = {};
  const header = [];
  [...block.children].forEach((row) => {
    const [keyCell, valueCell] = row.children;
    const key = keyCell?.textContent.trim().toLowerCase();
    if (valueCell && CONFIG_KEYS.includes(key)) config[key] = valueCell.textContent.trim();
    else header.push(...[...row.children].flatMap((cell) => [...cell.childNodes]));
  });
  return { config, header };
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

function imageUrl(product) {
  const img = product.images?.find((i) => i.roles?.includes('small_image')) || product.images?.[0];
  if (!img?.url) return null;
  const url = new URL(img.url, window.location.href);
  // Microsoft Scene7 CDN: fit the product inside a 498 x 410 box (2x the 249 x 205 card image)
  url.searchParams.set('wid', '498');
  url.searchParams.set('hei', '410');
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
    badge.textContent = `Save up to ${formatPrice({ value: savings, currency: final.currency })}`;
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
  const prefix = from ? 'From ' : '';
  if (savings >= 0.01) {
    const sr = document.createElement('span');
    sr.className = 'product-carousel-sr';
    sr.textContent = `Originally ${prefix}${formatPrice(regular)}, now ${prefix}${formatPrice(final)}`;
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

async function fetchProducts(urlpath, pageSize) {
  const filter = [
    { attribute: 'categoryPath', eq: urlpath },
    { attribute: 'visibility', in: ['Search', 'Catalog, Search'] },
  ];
  const { data, errors } = await CS_FETCH_GRAPHQL.fetchGraphQl(QUERY, {
    method: 'GET',
    variables: { filter, pageSize },
  });
  if (errors?.length) throw new Error(errors[0].message);
  return {
    total: data?.productSearch?.total_count || 0,
    products: (data?.productSearch?.items || []).map((i) => i.productView).filter(Boolean),
  };
}

function setupScroller(block, track, status, total) {
  const button = (dir, label) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `product-carousel-${dir}`;
    b.setAttribute('aria-label', label);
    b.setAttribute('aria-controls', track.id);
    return b;
  };
  const prev = button('prev', 'Previous products');
  const next = button('next', 'Next products');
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
    if (first > 0) status.textContent = `Showing ${first} through ${last} of ${total} items`;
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

  if (!config.urlpath) {
    block.hidden = true;
    return;
  }

  try {
    const { products } = await fetchProducts(config.urlpath, pageSize);
    if (!products.length) { block.hidden = true; return; }
    track.append(...products.map(renderCard));
    setupScroller(block, track, status, products.length);
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn('Unable to load product carousel', e);
    block.hidden = true;
  }
}
