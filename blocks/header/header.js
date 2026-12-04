/*
 * Header block
 * Renders the nav fragment (optional promo banner, brand, contextual nav, global megamenu,
 * tools, mobile extras, optional announcement bar) as a click-to-open dropdown header.
 * On desktop, items that don't fit the bar move into an overflow menu; on mobile the global
 * menu opens from a hamburger and
 * the contextual nav from a site-name row, both as accordion lists. All copy and links come
 * from the nav document; this file only adds structure, controls and behaviour.
 */

import { getMetadata } from '../../scripts/aem.js';

const isDesktop = window.matchMedia('(width >= 900px)');

const SITE_NAV = '/nav';

/**
 * Fetches a nav fragment. Local preview serves it under /content, DA/EDS at the root.
 * A missing custom nav falls back to the site nav.
 * @param {string} path Nav document path (from the page's `nav` metadata, default /nav)
 * @returns {Promise<{doc: Element, base: string}|null>}
 */
async function fetchNav(path = SITE_NAV) {
  let resp = await fetch(`/content${path}.plain.html`);
  if (!resp.ok) resp = await fetch(`${path}.plain.html`);
  if (!resp.ok) return path === SITE_NAV ? null : fetchNav(SITE_NAV);
  const doc = document.createElement('div');
  doc.innerHTML = await resp.text();
  // relative media paths are relative to the fragment, not the page
  doc.querySelectorAll('img[src], source[srcset]').forEach((media) => {
    const attr = media.hasAttribute('src') ? 'src' : 'srcset';
    const value = media.getAttribute(attr);
    if (value && !/^(https?:|\/|data:)/.test(value)) media.setAttribute(attr, new URL(value, resp.url).href);
  });
  return { doc, base: resp.url };
}

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  Object.entries(attrs).forEach(([k, v]) => {
    if (k === 'class') node.className = v;
    else node.setAttribute(k, v);
  });
  node.append(...children.filter(Boolean));
  return node;
}

let panelCount = 0;
const nextId = () => {
  panelCount += 1;
  return `nav-panel-${panelCount}`;
};

function setExpanded(button, open) {
  button.setAttribute('aria-expanded', String(open));
  document.getElementById(button.getAttribute('aria-controls'))?.toggleAttribute('hidden', !open);
}

/** Mirrors "any top-level panel open" on the nav element (used by page styles). */
function syncNavState(nav) {
  const open = !!nav.querySelector('[data-top-level][aria-expanded="true"]');
  nav.setAttribute('aria-expanded', String(open));
  nav.querySelectorAll('.nav-hamburger button').forEach((b) => {
    const target = document.getElementById(b.getAttribute('aria-controls'));
    b.setAttribute('aria-expanded', String(!!target && !target.hidden));
  });
}

/** Closes every top-level panel (optionally keeping one) and, on desktop, nested ones too. */
function closeAll(nav, except) {
  // desktop column titles are permanently open and the site-name row is mobile-only
  const selector = isDesktop.matches
    ? '[aria-expanded="true"][aria-controls]:not(.nav-mega-title, .nav-discover)'
    : '[data-top-level][aria-expanded="true"]';
  nav.querySelectorAll(selector).forEach((btn) => {
    if (btn !== except && !btn.closest('.nav-hamburger')) setExpanded(btn, false);
  });
  syncNavState(nav);
}

/**
 * Wires a button to show/hide a panel.
 * Desktop: one panel at a time. Mobile: accordions inside a menu stay independent.
 * @param {Element} button Trigger
 * @param {Element} panel Panel
 */
function wireToggle(button, panel) {
  if (!panel.id) panel.id = nextId();
  panel.setAttribute('hidden', '');
  button.setAttribute('aria-expanded', 'false');
  button.setAttribute('aria-controls', panel.id);
  button.addEventListener('click', () => {
    const nav = button.closest('nav');
    // the panel's own visibility is the source of truth (aria-expanded mirrors it)
    const open = panel.hasAttribute('hidden');
    // desktop: only panel-internal toggles nest; mobile: everything inside a menu is an accordion
    const nested = isDesktop.matches ? !!button.closest('.nav-panel') : !!button.closest('.nav-sections, .nav-mega');
    if (!nested) closeAll(nav, button);
    setExpanded(button, open);
    syncNavState(nav);
  });
}

/**
 * Builds a disclosure: a button that shows/hides a panel.
 * @param {string} label Button text
 * @param {Element} panel Panel content
 * @param {string} className Modifier class for the item
 * @param {boolean} topLevel Whether the trigger sits in the bar
 * @returns {Element} li element
 */
function disclosure(label, panel, className, topLevel) {
  const button = el('button', { type: 'button', class: 'nav-trigger' }, el('span', {}, label));
  if (topLevel) button.dataset.topLevel = '';
  wireToggle(button, panel);
  return el('li', { class: `nav-item nav-drop ${className}` }, button, panel);
}

function linkItem(a) {
  const link = a.cloneNode(true);
  link.className = 'nav-link';
  return el('li', { class: 'nav-item' }, link);
}

function panelList(ul) {
  const list = el('ul', { class: 'nav-panel-list' });
  [...ul.querySelectorAll(':scope > li')].forEach((li) => {
    const a = li.querySelector('a');
    if (a) list.append(linkItem(a));
  });
  return list;
}

/** Brand: logo link + site link(s). */
function buildBrand(section) {
  const brand = el('div', { class: 'nav-brand' });
  section.querySelectorAll('a').forEach((a) => {
    const link = a.cloneNode(true);
    const img = link.querySelector('img');
    if (img) {
      img.loading = 'eager';
      link.className = 'nav-logo';
      link.setAttribute('aria-label', img.alt || link.textContent.trim());
    } else {
      link.className = 'nav-site';
    }
    brand.append(link);
  });
  return brand;
}

/** Contextual nav: links and dropdowns from a nested list, plus an overflow menu. */
function buildSections(section, mobileLinks) {
  const sections = el('div', { class: 'nav-sections' });
  const list = el('ul', { class: 'nav-list' });
  mobileLinks.forEach((a) => {
    const item = linkItem(a);
    item.classList.add('nav-mobile-only');
    list.append(item);
  });
  const topList = section.querySelector(':scope > ul');
  [...(topList?.children || [])].forEach((li) => {
    const sub = li.querySelector(':scope > ul');
    const label = li.querySelector(':scope > p, :scope > a') || li;
    if (sub) {
      const panel = el('div', { class: 'nav-panel nav-dropdown' }, panelList(sub));
      const item = disclosure(label.textContent.trim(), panel, 'nav-menu', true);
      item.dataset.navOrder = list.children.length;
      list.append(item);
    } else {
      const a = li.querySelector('a');
      if (!a) return;
      const item = linkItem(a);
      item.dataset.navOrder = list.children.length;
      list.append(item);
    }
  });
  const moreLabel = [...section.querySelectorAll(':scope > p')].pop()?.textContent.trim();
  if (moreLabel) {
    const panel = el('div', { class: 'nav-panel nav-dropdown' }, el('ul', { class: 'nav-panel-list' }));
    const more = disclosure(moreLabel, panel, 'nav-more', true);
    more.hidden = true;
    list.append(more);
  }
  sections.append(list);
  return sections;
}

/** Global megamenu: label, top row, headed columns (accordions on mobile), footer link. */
function buildMegamenu(section) {
  const children = [...section.children];
  const label = children.find((c) => c.tagName === 'P' && !c.querySelector('a, strong'));
  // a top row is a list before the first column title (product menus have one; store menus don't)
  const firstTitle = children.findIndex((c) => c.tagName === 'P' && c.querySelector('strong'));
  const topRow = children.find((c, i) => c.tagName === 'UL' && (firstTitle < 0 || i < firstTitle));
  const columns = el('div', { class: 'nav-mega-columns' });
  children.forEach((c, i) => {
    const title = c.tagName === 'P' ? c.querySelector('strong') : null;
    const next = children[i + 1];
    if (title && next?.tagName === 'UL') {
      const list = panelList(next);
      const button = el('button', { type: 'button', class: 'nav-mega-title' }, el('span', {}, title.textContent.trim()));
      wireToggle(button, list);
      columns.append(el('div', { class: 'nav-mega-column' }, button, list));
    }
  });
  const footerLink = children.filter((c) => c.tagName === 'P' && c.querySelector('a')).pop()?.querySelector('a');
  const panel = el(
    'div',
    { class: 'nav-panel nav-mega' },
    topRow ? el('div', { class: 'nav-mega-top' }, panelList(topRow)) : null,
    columns,
    footerLink ? el('div', { class: 'nav-mega-bottom' }, footerLink.cloneNode(true)) : null,
  );
  return el('ul', { class: 'nav-list nav-global' }, disclosure(label?.textContent.trim() || '', panel, 'nav-menu nav-menu-mega', true));
}

const PROMO_DISMISSED_KEY = 'nav-promo-dismissed';

/**
 * Promo banner: image, bold title, text, dismiss label (plain paragraph) and CTA link.
 * Dismissing hides it for the rest of the browser session.
 * @param {Element} section Promo section of the nav fragment
 * @returns {Element|null}
 */
function buildPromo(section) {
  const paras = [...section.querySelectorAll(':scope > p')];
  const titlePara = paras.find((p) => p.querySelector('strong'));
  const title = titlePara?.textContent.trim() || '';
  try {
    if (title && sessionStorage.getItem(PROMO_DISMISSED_KEY) === title) return null;
  } catch { /* storage unavailable: show the banner */ }
  const imgPara = paras.find((p) => p.querySelector('img, picture'));
  const plain = paras.filter((p) => p !== titlePara && p !== imgPara && !p.querySelector('a, img, picture'));
  const [textPara, dismissPara] = plain;
  const cta = paras.find((p) => p.querySelector('a'))?.querySelector('a');

  const media = imgPara?.querySelector('picture, img')?.cloneNode(true);
  const content = el(
    'div',
    { class: 'nav-promo-content' },
    media ? el('span', { class: 'nav-promo-media' }, media) : null,
    el(
      'p',
      { class: 'nav-promo-text' },
      title ? el('strong', { class: 'nav-promo-title' }, title) : null,
      textPara ? el('span', { class: 'nav-promo-paragraph' }, textPara.textContent.trim()) : null,
    ),
  );
  const actions = el('div', { class: 'nav-promo-actions' });
  const banner = el('div', {
    class: 'nav-promo', role: 'region', 'aria-label': 'Promotional banner',
  }, content, actions);
  if (dismissPara) {
    const label = dismissPara.textContent.trim();
    const dismiss = el('button', { type: 'button', class: 'nav-promo-dismiss' }, label);
    dismiss.addEventListener('click', () => {
      banner.remove();
      try { sessionStorage.setItem(PROMO_DISMISSED_KEY, title); } catch { /* ignore */ }
    });
    actions.append(dismiss);
  }
  if (cta) {
    const link = cta.cloneNode(true);
    link.className = 'nav-promo-cta';
    actions.append(link);
  }
  return banner;
}

const ANNOUNCEMENT_DISMISSED_KEY = 'nav-announcement-dismissed';

/**
 * A nav section's `style`: Edge Delivery serves it as classes on the section div; the local
 * preview serves the raw section-metadata table (the fragment isn't decorated).
 * @param {Element} section Nav section
 * @returns {string[]} Class names
 */
function sectionStyles(section) {
  const row = [...section.querySelectorAll(':scope > .section-metadata > div')]
    .find((r) => r.children[0]?.textContent.trim().toLowerCase() === 'style');
  const authored = (row?.children[1]?.textContent || '').split(',')
    .map((s) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''));
  return [...new Set([...section.classList, ...authored])].filter(Boolean);
}

/**
 * Announcement bar under the header: text, optional link, dismiss label (last plain paragraph;
 * without one the bar has no close button). A section `style` (e.g. green) sets the colour.
 * Dismissing hides it for the rest of the browser session.
 * @param {Element} section Announcement section of the nav fragment
 * @returns {Element|null}
 */
function buildAnnouncement(section) {
  const paras = [...section.querySelectorAll(':scope > p')];
  const plain = paras.filter((p) => !p.querySelector('a, img, picture'));
  const dismissPara = plain.length > 1 ? plain[plain.length - 1] : null;
  const textParas = plain.filter((p) => p !== dismissPara);
  const label = textParas.map((p) => p.textContent.trim()).join(' ');
  try {
    if (label && sessionStorage.getItem(ANNOUNCEMENT_DISMISSED_KEY) === label) return null;
  } catch { /* storage unavailable: show the bar */ }
  const message = el('p', { class: 'nav-announcement-text' }, el('span', {}, label));
  const link = paras.find((p) => p.querySelector('a'))?.querySelector('a');
  if (link) {
    const a = link.cloneNode(true);
    a.className = 'nav-announcement-link';
    message.append(' ', a);
  }
  const bar = el('div', { class: 'nav-announcement', role: 'region', 'aria-label': 'Announcement' }, message);
  bar.classList.add(...sectionStyles(section));
  if (dismissPara) {
    const close = el('button', {
      type: 'button', class: 'nav-announcement-close', 'aria-label': dismissPara.textContent.trim(), title: dismissPara.textContent.trim(),
    });
    close.addEventListener('click', () => {
      bar.remove();
      try { sessionStorage.setItem(ANNOUNCEMENT_DISMISSED_KEY, label); } catch { /* ignore */ }
    });
    bar.append(close);
  }
  return bar;
}

/** Tools: search (opens an inline search form), cart and account links. */
function buildTools(section, nav) {
  const tools = el('div', { class: 'nav-tools' });
  const paras = [...section.querySelectorAll(':scope > p')];
  const cartPara = paras.find((p) => /\/cart\b/.test(p.querySelector('a')?.getAttribute('href') || ''));
  const rest = paras.filter((p) => p !== cartPara);
  const [searchPara, placeholderPara, cancelPara, ...accountParas] = rest;
  const searchLink = searchPara?.querySelector('a');
  if (searchLink) {
    const label = searchLink.textContent.trim();
    const open = el('button', {
      type: 'button', class: 'nav-search-toggle', 'aria-expanded': 'false', 'aria-label': label,
    }, el('span', {}, label));
    const input = el('input', {
      type: 'search', name: 'q', class: 'nav-search-input', placeholder: placeholderPara?.textContent.trim() || '', 'aria-label': label, autocomplete: 'off',
    });
    const submit = el('button', { type: 'submit', class: 'nav-search-submit', 'aria-label': label });
    const cancel = el('button', { type: 'button', class: 'nav-search-cancel' }, el('span', { class: 'nav-label' }, cancelPara?.textContent.trim() || ''));
    const form = el('form', {
      class: 'nav-search-form', role: 'search', action: searchLink.href, method: 'get',
    }, el('div', { class: 'nav-search-field' }, input, submit), cancel);
    form.hidden = true;
    const setOpen = (state) => {
      if (state) closeAll(nav);
      nav.classList.toggle('search-open', state);
      form.hidden = !state;
      open.setAttribute('aria-expanded', String(state));
      (state ? input : open).focus();
    };
    open.addEventListener('click', () => setOpen(true));
    cancel.addEventListener('click', () => setOpen(false));
    form.addEventListener('keydown', (e) => { if (e.key === 'Escape') setOpen(false); });
    form.addEventListener('submit', (e) => { if (!input.value.trim()) e.preventDefault(); });
    tools.append(open);
    nav.append(form);
  }
  const cartLink = cartPara?.querySelector('a');
  if (cartLink) {
    const cart = cartLink.cloneNode(true);
    cart.className = 'nav-cart';
    cart.setAttribute('aria-label', cart.textContent.trim());
    cart.replaceChildren(el('span', {}, cart.textContent.trim()));
    tools.append(cart);
  }
  const account = el('div', { class: 'nav-account' });
  accountParas.forEach((p, i) => {
    const a = p.querySelector('a');
    if (!a) return;
    const link = a.cloneNode(true);
    link.className = i === 0 ? 'nav-signin' : 'nav-avatar';
    account.append(link);
  });
  if (account.children.length) tools.append(account);
  return tools;
}

/**
 * Moves contextual items that don't fit the bar into the overflow menu (desktop only).
 * @param {Element} nav Header nav
 */
function fitOverflow(nav) {
  const list = nav.querySelector('.nav-sections > .nav-list');
  const more = list?.querySelector('.nav-more');
  if (!more) return;
  const moreList = more.querySelector('.nav-panel-list');
  // restore every item to the bar in its original order
  const items = [...nav.querySelectorAll('[data-nav-order]')].sort((a, b) => a.dataset.navOrder - b.dataset.navOrder);
  items.forEach((item) => list.insertBefore(item, more));
  more.hidden = true;
  if (!isDesktop.matches) return;
  const sections = nav.querySelector('.nav-sections');
  // like the source, keep room for the overflow trigger before deciding everything fits
  more.hidden = false;
  const reserve = more.offsetWidth + (parseFloat(getComputedStyle(list).columnGap) || 0);
  more.hidden = true;
  const fits = () => list.scrollWidth + (more.hidden ? reserve : 0) <= sections.clientWidth;
  if (fits()) return;
  more.hidden = false;
  const inBar = items.slice();
  while (!fits() && inBar.length > 1) {
    const item = inBar.pop();
    moreList.prepend(item);
  }
}

/**
 * loads and decorates the header, mainly the nav
 * @param {Element} block The header block element
 */
export default async function decorate(block) {
  // product pages can name their own nav (e.g. `nav: /nav-product`)
  const navMeta = getMetadata('nav');
  const navPath = navMeta
    ? new URL(navMeta, window.location).pathname.replace(/(\.plain)?\.html$/, '')
    : SITE_NAV;
  const fragment = await fetchNav(navPath);
  block.textContent = '';
  if (!fragment) return;
  const all = [...fragment.doc.children].filter((c) => c.tagName === 'DIV');
  // promo banner: image + bold title; announcement bar: starts with plain text and has no list;
  // the rest go by position
  const promoSec = all.find((c) => c.querySelector('img, picture') && c.querySelector('strong'));
  const announceSec = all.find((c) => c !== promoSec && !c.querySelector('ul, img, picture')
    && c.firstElementChild?.tagName === 'P' && !c.firstElementChild.querySelector('a'));
  const [brandSec, contextSec, globalSec, toolsSec, mobileSec] = all
    .filter((c) => c !== promoSec && c !== announceSec);

  const nav = el('nav', { id: 'nav', 'aria-expanded': 'false', 'aria-label': 'Main' });
  const bar = el('div', { class: 'nav-bar' });
  const brand = brandSec ? buildBrand(brandSec) : null;
  const menus = el('div', { class: 'nav-menus' });
  const sections = contextSec ? buildSections(contextSec, [...(mobileSec?.querySelectorAll('a') || [])]) : null;
  const right = el('div', { class: 'nav-right' });
  const mega = globalSec ? buildMegamenu(globalSec) : null;
  if (mega) right.append(mega);
  if (toolsSec) right.append(buildTools(toolsSec, nav));

  // mobile: hamburger opens the global menu, the site-name row opens the contextual nav
  const hamburger = el('div', { class: 'nav-hamburger' });
  const megaButton = mega?.querySelector('.nav-trigger');
  if (megaButton) {
    const button = el('button', {
      type: 'button', 'aria-controls': megaButton.getAttribute('aria-controls'), 'aria-expanded': 'false', 'aria-label': megaButton.textContent.trim(),
    }, el('span', { class: 'nav-hamburger-icon' }));
    button.addEventListener('click', () => megaButton.click());
    hamburger.append(button);
  }
  let discover = null;
  const siteLink = brand?.querySelector('.nav-site');
  if (sections && siteLink) {
    discover = el('button', { type: 'button', class: 'nav-discover' }, el('span', {}, siteLink.textContent.trim()));
    discover.dataset.topLevel = '';
    wireToggle(discover, sections);
  }

  // no site-name row (store pages): the hamburger menu lists the contextual nav first
  const megaPanel = mega?.querySelector('.nav-mega');
  if (!discover && contextSec && megaPanel) {
    const ctx = el('ul', { class: 'nav-list nav-mega-context' });
    [...(contextSec.querySelector(':scope > ul')?.children || [])].forEach((li) => {
      const sub = li.querySelector(':scope > ul');
      const label = li.querySelector(':scope > p, :scope > a') || li;
      if (sub) {
        const panel = el('div', { class: 'nav-panel nav-dropdown' }, panelList(sub));
        ctx.append(disclosure(label.textContent.trim(), panel, 'nav-menu'));
      } else if (li.querySelector('a')) {
        ctx.append(linkItem(li.querySelector('a')));
      }
    });
    megaPanel.prepend(ctx);
  }

  if (brand) bar.append(brand);
  if (sections) menus.append(sections);
  menus.append(right);
  bar.append(hamburger, menus);
  if (discover) bar.append(discover);
  nav.prepend(bar);

  // close panels on outside click and Escape
  document.addEventListener('click', (e) => {
    if (!nav.contains(e.target)) closeAll(nav);
  });
  nav.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    const open = [...nav.querySelectorAll('[data-top-level][aria-expanded="true"]')].pop();
    if (!open) return;
    closeAll(nav);
    (open.closest('.nav-menu-mega') && !isDesktop.matches ? hamburger.querySelector('button') : open).focus();
  });

  const wrapper = el('div', { class: 'nav-wrapper' }, nav);
  const promo = promoSec ? buildPromo(promoSec) : null;
  if (promo) block.append(promo);
  block.append(wrapper);
  const announcement = announceSec ? buildAnnouncement(announceSec) : null;
  if (announcement) block.append(announcement);

  // the contextual nav is a panel on mobile but always shown in the desktop bar
  const applyMode = () => {
    closeAll(nav);
    nav.classList.remove('search-open');
    nav.querySelector('.nav-search-form')?.setAttribute('hidden', '');
    if (sections) sections.hidden = !isDesktop.matches;
    if (discover) discover.setAttribute('aria-expanded', 'false');
    nav.querySelectorAll('.nav-mega-title').forEach((title) => {
      title.disabled = isDesktop.matches;
      setExpanded(title, isDesktop.matches);
    });
    fitOverflow(nav);
  };
  applyMode();
  isDesktop.addEventListener('change', applyMode);
  new ResizeObserver(() => fitOverflow(nav)).observe(wrapper);
  // fonts change text widths; refit once they're in
  document.fonts?.ready.then(() => fitOverflow(nav));
}
