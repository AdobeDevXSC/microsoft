/* eslint-disable */
/* global WebImporter */

/**
 * Sale page import: Microsoft Store Cyber Week sale page -> /deals/cyber-week.
 * Source: https://www.microsoft.com/en-us/store/b/sale
 *
 * Offer cards are NOT imported as static content. Each source tab panel becomes a section
 * tagged `tab | <label>` holding a live product-carousel (offers) block that lists catalog
 * products with `cyberweek = true` (per category for the Surface / XBOX tabs). Offers that are
 * not catalog products (Microsoft 365, XBOX Design Lab, bundles) are left out by design.
 *
 * Selectors verified in migration-work/sale/cleaned.html (reimagine-* web components).
 * Every query runs before main is cleared.
 */

// source tab panel id -> live offer grid config
const TAB_PANELS = {
  All: { filter: 'cyberweek=true', pagesize: '24' },
  Surface: { urlpath: 'surface', filter: 'cyberweek=true', pagesize: '24' },
  XBOX: { urlpath: 'xbox', filter: 'cyberweek=true', pagesize: '24' },
};

// "Need help with holiday shopping?" prompt pills (buttons in the source AI chat) -> links.
// Pills without a verified destination are skipped.
const GIFT_LINKS = {
  'xbox design lab': (document) => {
    const a = [...document.querySelectorAll('a[href*="xboxdesignlab.xbox.com"]')][0];
    return a ? a.getAttribute('href').replace(/[?&]icid=[^&]*/, '') : null;
  },
  'surface deals': () => '#surface-deals',
};

const TARGETS = {
  '/en-us/store/b/sale': '/deals/cyber-week',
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

/** Copy inline rich text (links, sup, strong) into a new element; drop source attributes. */
function rich(source, document, tag = 'p') {
  const out = document.createElement(tag);
  if (!source) return out;
  const copy = source.cloneNode(true);
  copy.querySelectorAll('svg, .sr-only, .sr-text, link, button, style, script').forEach((n) => n.remove());
  // unwrap custom elements (reimagine-*, dynamic-price) but keep their text
  [...copy.querySelectorAll('*')].reverse().forEach((n) => {
    if (n.tagName.includes('-')) n.replaceWith(...n.childNodes);
  });
  copy.querySelectorAll('*').forEach((n) => {
    [...n.attributes].forEach((attr) => { if (!['href', 'src', 'alt'].includes(attr.name)) n.removeAttribute(attr.name); });
  });
  out.innerHTML = copy.innerHTML.replace(/\s+/g, ' ').trim();
  return out;
}

function cta(a, document, style) {
  if (!a) return null;
  const p = document.createElement('p');
  const link = document.createElement('a');
  link.href = a.getAttribute('href') || a.href;
  link.textContent = clean(a.textContent);
  if (style === 'primary') { const s = document.createElement('strong'); s.append(link); p.append(s); }
  else if (style === 'secondary') { const e = document.createElement('em'); e.append(link); p.append(e); }
  else p.append(link);
  return p;
}

function table(document, name, rows) {
  return WebImporter.DOMUtils.createTable([[name], ...rows], document);
}

function sectionMeta(document, entries) {
  return table(document, 'Section Metadata', Object.entries(entries).map(([k, v]) => [k, v]));
}

// ---------- parsers ----------

// Hero: page title + pill tab labels (+ which tab panels exist)
function parseHeroAndTabs(document) {
  const h1 = document.querySelector('main reimagine-base-ui-shell h1');
  if (!h1) warn('parseHeroAndTabs', 'reimagine-base-ui-shell h1');
  const tabs = document.querySelector('main reimagine-tabs-v1');
  const pills = tabs ? [...tabs.querySelectorAll('reimagine-pill')] : [];
  const panels = tabs ? [...tabs.querySelectorAll('reimagine-tab-panel')] : [];
  const entries = pills.map((pill, i) => ({ label: clean(pill.textContent), panel: panels[i]?.id }))
    .filter((t) => t.label && TAB_PANELS[t.panel]);
  if (!entries.length) warn('parseHeroAndTabs', 'reimagine-pill / reimagine-tab-panel');
  const tabsBlock = entries.length
    ? table(document, 'Tabs', entries.map((t, i) => {
      if (i > 0) return [t.label];
      const s = document.createElement('strong'); s.textContent = t.label; return [s];
    }))
    : null;
  return { title: h1 ? el(document, 'h1', clean(h1.textContent)) : null, tabsBlock, entries };
}

// One live offer grid per tab
function offerGrid(document, panelId) {
  const cfg = TAB_PANELS[panelId];
  const rows = [];
  if (cfg.urlpath) rows.push(['urlpath', cfg.urlpath]);
  if (cfg.filter) rows.push(['filter', cfg.filter]);
  if (cfg.pagesize) rows.push(['pagesize', cfg.pagesize]);
  return table(document, 'Product Carousel (offers)', rows);
}

// "Need help with holiday shopping?"
function parseGiftHelp(document) {
  const root = document.querySelector('main .msstore-chatonpage');
  if (!root) { warn('parseGiftHelp', '.msstore-chatonpage'); return []; }
  const nodes = [];
  const h = root.querySelector('h2');
  if (h) nodes.push(el(document, 'h2', clean(h.textContent)));
  const sub = root.querySelector('.subtitle');
  if (sub && clean(sub.textContent)) nodes.push(el(document, 'p', clean(sub.textContent)));
  const links = [...root.querySelectorAll('.msstore-chatonpage__prompt-pill')].map((pill) => {
    const label = clean(pill.textContent);
    const href = GIFT_LINKS[label.toLowerCase()]?.(document);
    if (!href) { console.warn(`⚠️ gift-help pill "${label}" has no destination - skipped`); return null; }
    const a = document.createElement('a');
    a.href = href;
    a.textContent = label;
    return a;
  }).filter(Boolean);
  if (links.length) nodes.push(table(document, 'Link Chips', [links]));
  return nodes;
}

function featureCard(card, document, base) {
  const img = image(card.querySelector('reimagine-media img, img'), document, base);
  const body = [];
  const tag = card.querySelector('reimagine-tag, reimagine-badge-v2');
  if (tag && clean(tag.textContent)) body.push(el(document, 'p', clean(tag.textContent)));
  const block = card.querySelector('reimagine-text-block-v1') || card;
  const h = block.querySelector('h1, h2, h3, h4');
  if (h) body.push(el(document, 'h3', clean(h.textContent)));
  const paras = [...block.querySelectorAll('p')].filter((p) => clean(p.textContent));
  // some cards keep their copy in plain <div>s: use the innermost ones that hold text
  const texts = paras.length ? paras : [...block.querySelectorAll('div')]
    .filter((d) => clean(d.textContent) && !d.querySelector('div, h1, h2, h3, h4'));
  texts.forEach((n) => body.push(rich(n, document)));
  const links = [...card.querySelectorAll('reimagine-button-group-v1 a, reimagine-button-v1 a')];
  links.forEach((a, i) => body.push(cta(a, document, i === 0 ? 'primary' : undefined)));
  return [img || '', body.filter(Boolean)];
}

// "Trade in and save": heading + 3 trade-in cards
function parseTradeIn(document, base) {
  const section = [...document.querySelectorAll('main div.featured')].find((d) => /Trade in and save/i.test(d.textContent));
  if (!section) { warn('parseTradeIn', 'div.featured (Trade in and save)'); return []; }
  const h = section.querySelector('reimagine-heading-block-v1 h1, reimagine-heading-block-v1 h2, h1, h2');
  const cards = [...section.querySelectorAll('reimagine-card-feature-v1')].map((c) => featureCard(c, document, base));
  return [h ? el(document, 'h2', clean(h.textContent)) : null, cards.length ? table(document, 'Cards Content (trade-in)', cards) : null];
}

// "Why buy from Microsoft Store": heading + 4 cards (2 x 2) + outline button
function parseWhyBuy(document, base) {
  const shell = [...document.querySelectorAll('main reimagine-base-ui-shell')].find((d) => /Why buy from Microsoft Store/i.test(d.textContent));
  if (!shell) { warn('parseWhyBuy', 'reimagine-base-ui-shell (Why buy)'); return []; }
  const h = shell.querySelector('reimagine-heading-block-v1 h2, h2');
  const cards = [...shell.querySelectorAll('reimagine-card-feature-v1')].map((c) => {
    const [img, body] = featureCard(c, document, base);
    return [img, body.filter((n) => !n.querySelector?.('a'))];
  });
  const btn = [...shell.querySelectorAll('a')].find((a) => /Learn about all the benefits/i.test(a.textContent));
  return [
    h ? el(document, 'h2', clean(h.textContent)) : null,
    cards.length ? table(document, 'Cards Content (benefits, two-up)', cards) : null,
    cta(btn, document, 'secondary'),
  ];
}

// FAQ: heading + Accordion FAQ rows question | answer
function parseFaq(document) {
  const acc = document.querySelector('main reimagine-accordion-v1');
  if (!acc) { warn('parseFaq', 'reimagine-accordion-v1'); return []; }
  const h = acc.querySelector('reimagine-heading-block-v1 h2, h2');
  const rows = [...acc.querySelectorAll('reimagine-accordion-item-v1')].map((item) => {
    const q = clean(item.querySelector(':scope > div')?.textContent);
    const answers = [...item.querySelectorAll(':scope > p, :scope > div ~ *')]
      .filter((n, i, arr) => clean(n.textContent) && arr.indexOf(n) === i)
      .map((n) => rich(n, document));
    return [q, answers];
  }).filter(([q]) => q);
  return [h ? el(document, 'h2', clean(h.textContent)) : null, rows.length ? table(document, 'Accordion FAQ', rows) : null];
}

// Legal small print: every non-empty paragraph / list item of the footnote component
function parseLegal(document) {
  const fn = document.querySelector('main reimagine-footnote');
  if (!fn) { warn('parseLegal', 'reimagine-footnote'); return []; }
  const out = [];
  fn.querySelectorAll('p, li').forEach((n) => {
    if (n.tagName === 'P' && n.closest('li')) return;
    if (!clean(n.textContent)) return;
    out.push(rich(n, document));
  });
  return out;
}

export default {
  transform({ document, url, params }) {
    const main = document.body;
    const base = url;
    const sourcePath = new URL(params?.originalURL || url).pathname.replace(/\/+$/, '');

    // STEP 1: extract
    const { title, tabsBlock, entries } = parseHeroAndTabs(document);
    const grids = entries.map((t) => ({ label: t.label, grid: offerGrid(document, t.panel) }));
    const giftHelp = parseGiftHelp(document);
    const tradeIn = parseTradeIn(document, base);
    const whyBuy = parseWhyBuy(document, base);
    const faq = parseFaq(document);
    const legal = parseLegal(document);
    const meta = {
      Title: clean(document.querySelector('title')?.textContent) || 'Microsoft Store Cyber Week Deals',
      Description: document.querySelector('meta[name="description"]')?.content || '',
      // light store look + the newer Microsoft Store card design (styles.css body.store-modern)
      Template: 'store-deals',
      Theme: 'store-modern',
    };
    const ogImage = document.querySelector('meta[property="og:image"]')?.content;

    // STEP 2: clear
    main.innerHTML = '';

    // STEP 3: sections
    const sections = [
      [title, tabsBlock, sectionMeta(document, { style: 'glow' })],
      ...grids.map((g) => [g.grid, sectionMeta(document, { style: 'glow', tab: g.label })]),
      giftHelp.length ? [...giftHelp, sectionMeta(document, { style: 'midnight' })] : [],
      tradeIn.filter(Boolean).length ? [...tradeIn, sectionMeta(document, { style: 'sand' })] : [],
      whyBuy.filter(Boolean).length ? [...whyBuy, sectionMeta(document, { style: 'glow' })] : [],
      faq,
      legal.length ? [...legal, sectionMeta(document, { style: 'legal' })] : [],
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
