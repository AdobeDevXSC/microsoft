import {
  loadHeader,
  loadFooter,
  decorateIcons,
  decorateSections,
  decorateBlocks,
  decorateTemplateAndTheme,
  waitForFirstImage,
  loadSection,
  loadSections,
  loadCSS,
  buildBlock,
  readBlockConfig,
  toClassName,
} from './aem.js';
import {
  runExperimentation,
  runExperimentationLazy,
} from './experiment-loader.js';

const experimentationConfig = {
  // .live and custom domains are production: no simulation UI there
  isProd: () => !window.location.hostname.endsWith('.page')
    && window.location.hostname !== 'localhost',
  // the Sidekick experimentation panel requests Results only when this is set;
  // until RUM has real data for this host it shows labeled sample data
  prodHost: 'main--microsoft--adobedevxsc.aem.live',
  audiences: {
    mobile: () => window.innerWidth < 600,
    desktop: () => window.innerWidth >= 600,
  },
};

// pages with these blocks load scripts/commerce.js and the drop-ins; other pages skip them
const COMMERCE_BLOCKS = '.product-details, .product-list-page, .product-recommendations, .product-carousel, .cards-commerce';

if (window.trustedTypes && window.trustedTypes.createPolicy) {
  const innerTT = window.trustedTypes.createPolicy('tt-inner', {
    createHTML: (s) => s, // avoid stack overflow
  });

  window.trustedTypes.createPolicy('default', {
    createHTML: (input, type, sink) => {
      let processedInput = input;
      if (/srcdoc\s*=/i.test(processedInput)) {
        const doc = new DOMParser().parseFromString(innerTT.createHTML(processedInput), 'text/html');
        doc.querySelectorAll('iframe[srcdoc]').forEach((el) => el.removeAttribute('srcdoc'));
        processedInput = doc.body.innerHTML;
      }
      if (sink.includes('createContextualFragment') || sink.includes('Document write')) {
        const doc = new DOMParser().parseFromString(innerTT.createHTML(processedInput), 'text/html');
        doc.querySelectorAll('script').forEach((el) => el.remove());
        processedInput = doc.body.innerHTML;
      }
      return processedInput;
    },
    createScriptURL: (input) => input,
    createScript: (input) => input,
  });
}

/**
 * load fonts.css and set a session storage flag
 */
async function loadFonts() {
  await loadCSS(`${window.hlx.codeBasePath}/styles/fonts.css`);
  try {
    if (!window.location.hostname.includes('localhost')) sessionStorage.setItem('fonts-loaded', 'true');
  } catch (e) {
    // do nothing
  }
}

/**
 * Opens links to `/modals/...` pages in a dialog instead of navigating.
 * @param {Element} element The container element
 */
function autolinkModals(element) {
  element.addEventListener('click', async (e) => {
    const origin = e.target.closest('a');
    if (origin && origin.href && origin.href.includes('/modals/')) {
      e.preventDefault();
      const { openModal } = await import(`${window.hlx.codeBasePath}/blocks/modal/modal.js`);
      openModal(origin.href);
    }
  });
}

/**
 * Turns `/widgets/...` links into widget blocks.
 * @param {Element} main The container element
 */
function buildWidgetAutoBlocks(main) {
  const widgetLinks = [...main.querySelectorAll('a[href*="/widgets/"]')];
  widgetLinks.forEach((link) => {
    if (link.closest('.widget')) return;
    const newLink = link.cloneNode(true);
    const widgetBlock = buildBlock('widget', { elems: [newLink] });
    const p = link.closest('p');
    if (
      p
      && p.querySelectorAll('a').length === 1
      && p.querySelector('a') === link
      && p.textContent.trim() === link.textContent.trim()
    ) {
      p.replaceWith(widgetBlock);
    } else {
      link.replaceWith(widgetBlock);
    }
  });
}

/**
 * Builds all synthetic blocks in a container element.
 * @param {Element} main The container element
 */
function buildAutoBlocks(main) {
  try {
    // auto load `*/fragments/*` references
    const fragments = [...main.querySelectorAll('a[href*="/fragments/"]')].filter((f) => !f.closest('.fragment, .lazy-fragment'));
    if (fragments.length > 0) {
      // eslint-disable-next-line import/no-cycle
      import('../blocks/fragment/fragment.js').then(({ loadFragment }) => {
        fragments.forEach(async (fragment) => {
          try {
            const { pathname } = new URL(fragment.href);
            const frag = await loadFragment(pathname);
            fragment.parentElement.replaceWith(...frag.children);
          } catch (error) {
            // eslint-disable-next-line no-console
            console.error('Fragment loading failed', error);
          }
        });
      });
    }
    buildWidgetAutoBlocks(main);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Auto Blocking failed', error);
  }
}

/**
 * Decorates formatted links to style them as buttons.
 * @param {HTMLElement} main The main container element
 */
function decorateButtons(main) {
  main.querySelectorAll('p a[href]').forEach((a) => {
    a.title = a.title || a.textContent;
    const p = a.closest('p');
    const text = a.textContent.trim();

    // quick structural checks
    if (a.querySelector('img') || p.textContent.trim() !== text) return;

    // skip URL display links
    try {
      if (new URL(a.href).href === new URL(text, window.location).href) return;
    } catch { /* continue */ }

    // require authored formatting for buttonization
    const strong = a.closest('strong');
    const em = a.closest('em');
    if (!strong && !em) return;

    p.className = 'button-wrapper';
    a.className = 'button';
    if (strong && em) { // high-impact call-to-action
      a.classList.add('accent');
      const outer = strong.contains(em) ? strong : em;
      outer.replaceWith(a);
    } else if (strong) {
      a.classList.add('primary');
      strong.replaceWith(a);
    } else {
      a.classList.add('secondary');
      em.replaceWith(a);
    }
  });
}

/**
 * Applies section metadata blocks to their sections:
 * `style` becomes classes, `id` becomes the section id, anything else a data attribute.
 * @param {Element} main The container element
 */
function decorateSectionMetadata(main) {
  main.querySelectorAll(':scope > .section > div > .section-metadata').forEach((meta) => {
    const section = meta.closest('.section');
    Object.entries(readBlockConfig(meta)).forEach(([key, value]) => {
      if (key === 'style') {
        value.split(',').map((v) => toClassName(v.trim())).filter(Boolean)
          .forEach((style) => section.classList.add(style));
      } else if (key === 'id') {
        section.id = toClassName(value);
      } else {
        section.dataset[key.replace(/-([a-z])/g, (m, c) => c.toUpperCase())] = value;
      }
    });
    const wrapper = meta.parentElement;
    meta.remove();
    if (!wrapper.children.length) wrapper.remove();
  });
}

/**
 * Marks the paragraph right after a default-content h2/h3 as its intro (`p.intro`).
 * CSS styles the class rather than `h2 + p`: in the DA quick-edit canvas every heading and
 * paragraph sits in its own editor wrapper, so sibling selectors stop matching there.
 * @param {Element} main The container element
 */
function decorateIntros(main) {
  main.querySelectorAll('.default-content-wrapper :is(h2, h3) + p').forEach((p) => {
    p.classList.add('intro');
  });
}

/**
 * Decorates the main element.
 * @param {Element} main The main element
 */
// eslint-disable-next-line import/prefer-default-export
export function decorateMain(main) {
  decorateIcons(main);
  buildAutoBlocks(main);
  decorateSections(main);
  decorateSectionMetadata(main);
  decorateBlocks(main);
  decorateButtons(main);
  decorateIntros(main);
}

/**
 * Loads everything needed to get to LCP.
 * @param {Element} doc The container element
 */
async function loadEager(doc) {
  // derive language from the locale folder (e.g. /en-us/ -> en-US), default to en
  const [, lang, region] = window.location.pathname.match(/^\/([a-z]{2})-([a-z]{2})(\/|$)/) || [];
  document.documentElement.lang = lang ? `${lang}-${region.toUpperCase()}` : 'en';
  decorateTemplateAndTheme();
  // swaps in the variant's content, so it must run before the commerce block check
  await runExperimentation(doc, experimentationConfig);
  const main = doc.querySelector('main');
  if (main) {
    const commerce = main.querySelector(COMMERCE_BLOCKS) ? await import('./commerce.js') : null;
    if (commerce) {
      try {
        await commerce.initializeCommerce();
      } catch (e) {
        // eslint-disable-next-line no-console
        console.error('Commerce initialization failed', e);
      }
    }
    // DA quick-edit can replace and decorate main while commerce initializes;
    // decorating it again re-wraps sections into bogus blocks.
    if (!main.querySelector(':scope > .section')) decorateMain(main);
    if (commerce) {
      try {
        if (main.querySelector('.product-details')) await import('./initializers/pdp.js');
        await commerce.loadCommerceEager();
      } catch (e) {
        // eslint-disable-next-line no-console
        console.error('Commerce eager loading failed', e);
      }
    }
    document.body.classList.add('appear');
    await loadSection(main.querySelector('.section'), waitForFirstImage);
  }

  try {
    /* if desktop (proxy for fast connection) or fonts already loaded, load fonts.css */
    if (window.innerWidth >= 900 || sessionStorage.getItem('fonts-loaded')) {
      loadFonts();
    }
  } catch (e) {
    // do nothing
  }
}

/**
 * Loads everything that doesn't need to be delayed.
 * @param {Element} doc The container element
 */
async function loadLazy(doc) {
  autolinkModals(doc);
  loadHeader(doc.querySelector('body > header'));

  const main = doc.querySelector('main');
  await loadSections(main);
  if (main?.querySelector(COMMERCE_BLOCKS)) {
    import('./commerce.js').then((commerce) => commerce.loadCommerceLazy());
  }

  const { hash } = window.location;
  if (hash && main?.querySelector('.lazy-fragment-pending')) {
    // content above the target may not be loaded yet
    import('./lazy-fragments.js').then(({ loadUntil }) => loadUntil(decodeURIComponent(hash.substring(1))));
  } else {
    const element = hash ? doc.getElementById(hash.substring(1)) : false;
    if (hash && element) element.scrollIntoView();
  }

  loadFooter(doc.querySelector('body > footer'));

  loadCSS(`${window.hlx.codeBasePath}/styles/lazy-styles.css`);
  loadFonts();
  runExperimentationLazy(doc, experimentationConfig);
}

/**
 * Loads everything that happens a lot later,
 * without impacting the user experience.
 */
function loadDelayed() {
  import('./consent-check.js');
  // load anything that can be postponed to the latest here
}

async function loadPage() {
  await loadEager(document);
  await loadLazy(document);
  loadDelayed();
}

loadPage();
