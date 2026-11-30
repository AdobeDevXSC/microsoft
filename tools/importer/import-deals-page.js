/* eslint-disable */
/* global WebImporter */

/**
 * Deals page import: Microsoft Store sale page -> EDS page with live ACO product carousels.
 * Source: https://www.microsoft.com/en-us/store/b/black-friday
 * Target: /deals/black-friday
 *
 * Product rows (.productcards) are NOT imported as static cards: each becomes a
 * product-carousel block that lists an ACO category at runtime. Rows whose products are not
 * in the catalog (XBOX consoles) are skipped. Everything else is authored content.
 *
 * All selectors verified in migration-work/black-friday/cleaned.html. Every query runs
 * before main is cleared.
 */

// source product row heading -> ACO category + "See all" target
const PRODUCT_ROWS = {
  'surface devices': { urlpath: 'surface' },
  'xbox accessories': { urlpath: 'xbox/accessories', seeAll: '/xbox/accessories' },
  // 'xbox consoles': no consoles in the ACO catalog yet - row skipped
};

// source path -> target page path
const TARGETS = {
  '/en-us/store/b/black-friday': '/deals/black-friday',
};

function clean(text) {
  return (text || '').replace(/[\s​]+/g, ' ').trim();
}

function warn(name, selector) {
  console.warn(`⚠️ ${name}: ${selector} not found in document`);
}

function imgSrc(img, base) {
  const raw = img.getAttribute('data-src') || img.currentSrc || img.getAttribute('src') || '';
  if (!raw || raw.startsWith('data:')) return '';
  try { return new URL(raw, base).href; } catch (e) { return raw; }
}

function image(img, document, base) {
  if (!img) return null;
  const src = imgSrc(img, base);
  if (!src) return null;
  const out = document.createElement('img');
  out.src = src;
  out.alt = clean(img.getAttribute('alt'));
  return out;
}

function el(document, tag, text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

/** Copy inline rich text (links, sup, strong) from a source node into a new element. */
function rich(source, document, tag = 'p') {
  const out = document.createElement(tag);
  if (!source) return out;
  const copy = source.cloneNode(true);
  copy.querySelectorAll('svg, .glyph, .sr-only, .sr-text, link, button').forEach((n) => n.remove());
  copy.querySelectorAll('*').forEach((n) => {
    [...n.attributes].forEach((attr) => { if (!['href', 'src', 'alt'].includes(attr.name)) n.removeAttribute(attr.name); });
  });
  out.innerHTML = copy.innerHTML.replace(/\s+/g, ' ').trim();
  return out;
}

/** Paragraphs of a node: nested <p> become their own paragraphs, loose inline content another. */
function paragraphs(node, document) {
  const nested = [...node.querySelectorAll(':scope > p, :scope > div > p, :scope > span > p')];
  if (!nested.length) return [rich(node, document)];
  const out = [];
  const lead = node.cloneNode(true);
  lead.querySelectorAll('p').forEach((p) => p.remove());
  if (clean(lead.textContent)) out.push(rich(lead, document));
  nested.forEach((p) => { if (clean(p.textContent)) out.push(rich(p, document)); });
  return out;
}

/** Link paragraph; strong = primary button, em = secondary (scripts.js decorateButtons). */
function cta(a, document, style) {
  if (!a) return null;
  const p = document.createElement('p');
  const link = document.createElement('a');
  link.href = a.href || a.getAttribute('href');
  link.textContent = clean(a.textContent);
  if (style === 'primary') { const s = document.createElement('strong'); s.append(link); p.append(s); }
  else if (style === 'secondary') { const e = document.createElement('em'); e.append(link); p.append(e); }
  else p.append(link);
  return p;
}

function table(document, name, rows) {
  return WebImporter.DOMUtils.createTable([[name], ...rows], document);
}

// ---------- parsers ----------

// Page title (h1) of the first area heading
function parseTitle(document) {
  const h = document.querySelector('main .areaheading h1');
  if (!h) { warn('parseTitle', 'main .areaheading h1'); return null; }
  return el(document, 'h1', clean(h.textContent));
}

// Feature card under the title: image | heading, text, CTA  -> Columns Media (warm)
function parseFeature(document, base) {
  const root = document.querySelector('main .feature');
  if (!root) { warn('parseFeature', 'main .feature'); return null; }
  const row = root.querySelector('.row');
  const cells = [...(row?.children || [])].map((col) => {
    const img = col.querySelector('img');
    if (img && !col.querySelector('.card-body')) return image(img, document, base) || '';
    const body = col.querySelector('.card-body') || col;
    const out = [];
    const h = [...body.querySelectorAll('h1, h2, h3')].find((n) => clean(n.textContent));
    if (h) out.push(el(document, 'h2', clean(h.textContent)));
    const text = body.querySelector('.mb-3');
    if (text) out.push(rich(text, document));
    body.querySelectorAll('.link-group a').forEach((a) => out.push(cta(a, document, 'primary')));
    return out.filter(Boolean);
  });
  return table(document, 'Columns Media (warm)', [cells]);
}

// Product rows -> Product Carousel blocks (live ACO category); unknown rows are skipped
function parseProductRows(document) {
  return [...document.querySelectorAll('main .productcards')].map((row) => {
    const h = row.querySelector('h2');
    const name = clean(h?.textContent);
    const target = PRODUCT_ROWS[name.toLowerCase()];
    if (!target) { console.warn(`⚠️ product row "${name}" has no catalog category - skipped`); return null; }
    const heading = el(document, 'h2', name);
    const seeAllSrc = row.querySelector('.product-cards-see-all-link');
    const header = [heading];
    if (seeAllSrc) {
      const link = document.createElement('a');
      link.href = target.seeAll || seeAllSrc.href || seeAllSrc.getAttribute('href');
      link.textContent = clean(seeAllSrc.textContent) || 'See all';
      const p = document.createElement('p');
      p.append(link);
      header.push(p);
    }
    return table(document, 'Product Carousel', [[header], ['urlpath', target.urlpath]]);
  }).filter(Boolean);
}

// "Why buy from Microsoft Store" experience fragment
function parseWhyBuy(document, base) {
  const xf = [...document.querySelectorAll('main .experiencefragment')].find((x) => /Why buy/i.test(x.textContent));
  if (!xf) { warn('parseWhyBuy', '.experiencefragment (Why buy)'); return []; }
  const nodes = [];
  const h = xf.querySelector('h2');
  if (h) nodes.push(el(document, 'h2', clean(h.textContent)));
  const rows = [...xf.querySelectorAll('.content-card .card')].map((card) => {
    const img = image(card.querySelector('img'), document, base);
    const body = [];
    const t = card.querySelector('.component-heading, h3');
    if (t) body.push(el(document, 'h3', clean(t.textContent)));
    const text = card.querySelector('.card-body > div, .card-body > p');
    if (text) body.push(rich(text, document));
    card.querySelectorAll('.card-footer a, .link-group a').forEach((a) => body.push(cta(a, document)));
    return [img || '', body.filter(Boolean)];
  });
  if (rows.length) nodes.push(table(document, 'Cards Content (benefits)', rows));
  const btn = xf.querySelector('.btn-outline-primary');
  if (btn) nodes.push(cta(btn, document, 'secondary'));
  return nodes;
}

// FAQ: heading + Accordion (FAQ) rows question | answer
function parseFaq(document) {
  const acc = document.querySelector('main .accordion-component');
  if (!acc) { warn('parseFaq', '.accordion-component'); return []; }
  const container = acc.closest('.container') || acc.parentElement;
  const nodes = [];
  const h = container.querySelector('.areaheading h2');
  if (h) nodes.push(el(document, 'h2', clean(h.textContent)));
  const rows = [...acc.querySelectorAll('.accordion > li')].map((li) => {
    const q = clean(li.querySelector('.accordion-header')?.textContent);
    const body = li.querySelector('.accordion-body');
    return [q, body ? paragraphs(body, document) : ''];
  }).filter(([q]) => q);
  if (rows.length) nodes.push(table(document, 'Accordion FAQ', rows));
  return nodes;
}

// Legal: "Discounts" div.small, then list items / paragraphs, in document order
function parseLegal(document) {
  const xf = [...document.querySelectorAll('main .experiencefragment')].find((x) => x.textContent.includes('Discounts:'));
  if (!xf) { warn('parseLegal', '.experiencefragment (Discounts:)'); return []; }
  const out = [];
  xf.querySelectorAll('div.small, li, p').forEach((n) => {
    if (n.tagName === 'P' && n.closest('li, div.small')) return;
    if (n.tagName === 'LI' && n.closest('div.small')) return;
    if (!clean(n.textContent)) return;
    out.push(...paragraphs(n, document));
  });
  return out;
}

export default {
  transform({ document, url, params }) {
    const main = document.body;
    const base = url;
    const sourcePath = new URL(params?.originalURL || url).pathname.replace(/\/+$/, '');

    // STEP 1: extract
    const title = parseTitle(document);
    const feature = parseFeature(document, base);
    const carousels = parseProductRows(document);
    const whyBuy = parseWhyBuy(document, base);
    const faq = parseFaq(document);
    const legal = parseLegal(document);
    const meta = {
      Title: clean(document.querySelector('title')?.textContent) || 'Black Friday Deals | Microsoft Store',
      Description: document.querySelector('meta[name="description"]')?.content || '',
      // light Microsoft Store look, 1152px container (styles.css body.store-deals)
      Template: 'store-deals',
    };
    const ogImage = document.querySelector('meta[property="og:image"]')?.content;

    // STEP 2: clear
    main.innerHTML = '';

    // STEP 3: rebuild sections in page order
    const sections = [
      [title, feature],
      ...carousels.map((c) => [c]),
      whyBuy,
      faq,
      // legal copy: 14px small print (styles.css .section.legal)
      legal.length ? [...legal, table(document, 'Section Metadata', [['style', 'legal']])] : [],
    ];
    sections.forEach((nodes) => {
      const items = nodes.filter(Boolean);
      if (!items.length) return;
      if (main.children.length) main.append(document.createElement('hr'));
      items.forEach((n) => main.append(n));
    });

    // STEP 4: metadata
    if (ogImage) { const img = document.createElement('img'); img.src = ogImage; meta.Image = img; }
    main.append(WebImporter.Blocks.getMetadataBlock(document, meta));

    const rawPath = TARGETS[sourcePath] || sourcePath.replace(/^\/en-us\/store\/b\//, '/deals/');
    return [{ element: main, path: WebImporter.FileUtils.sanitizePath(rawPath) }];
  },
};
