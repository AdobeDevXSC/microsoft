/*
 * Microsoft Store sticky tab bar (microsoft.com PDP `.stickyRoot`), shared by the Tabs (folder)
 * block and the Product Details block's own tabs on store-pdp pages.
 *
 * The bar sticks to the top of the window while its tab panels scroll. It always reserves an
 * 80px row above the tabs; once the bar is stuck that row shows the product name, price and
 * the Buy on Microsoft Store button (name hidden on small screens), copied from the page's
 * Product Details block. Styles: styles/styles.css (`.store-sticky`).
 */

function copyText(selector, root) {
  return root?.querySelector(selector)?.textContent.trim() || '';
}

/**
 * Fills the summary row from a Product Details block (its rendered title, price and buy link).
 * @param {Element} summary Summary row
 * @param {Element} productBlock Product Details block
 */
function fillSummary(summary, productBlock) {
  const title = summary.querySelector('.store-sticky-title');
  const price = summary.querySelector('.store-sticky-price');
  const cta = summary.querySelector('.store-sticky-cta');
  title.textContent = copyText('.pdp-header__title', productBlock);
  const priceNode = productBlock?.querySelector('.product-details__price');
  price.replaceChildren(...(priceNode ? [...priceNode.cloneNode(true).childNodes] : []));
  const buy = productBlock?.querySelector('.product-details__buy');
  cta.replaceChildren();
  if (buy) {
    const link = buy.cloneNode(true);
    link.className = 'button primary';
    link.removeAttribute('id');
    cta.append(link);
  }
}

/**
 * Makes a tab bar sticky with the product summary row.
 * @param {object} options
 * @param {Element} options.sticky Element that sticks (its parent bounds how long it sticks)
 * @param {Element} options.host Element that gets the summary row (aligned with the tab list)
 * @param {Element} [options.productBlock] Product Details block to copy the summary from
 * @returns {{scrollToStart: Function}} Scrolls back to the start of the panels when stuck
 */
export default function initStickyTabs({ sticky, host, productBlock }) {
  sticky.classList.add('store-sticky');
  const summary = document.createElement('div');
  summary.className = 'store-sticky-summary';
  summary.innerHTML = `
    <p class="store-sticky-title"></p>
    <div class="store-sticky-buy">
      <p class="store-sticky-price"></p>
      <p class="store-sticky-cta"></p>
    </div>`;
  host.prepend(summary);

  // page position the bar would have without sticking (just after the element before it)
  const naturalTop = () => {
    const prev = sticky.previousElementSibling;
    const edge = prev
      ? prev.getBoundingClientRect().bottom
      : sticky.parentElement.getBoundingClientRect().top;
    return edge + window.scrollY;
  };

  // stuck while the page is scrolled past the bar's own position and the bar is pinned on top
  let wasStuck = false;
  const update = () => {
    const rect = sticky.getBoundingClientRect();
    const stuck = window.scrollY > naturalTop() && rect.top <= 0 && rect.bottom > 0;
    if (stuck && !wasStuck) {
      fillSummary(summary, productBlock || document.querySelector('main .product-details'));
    }
    sticky.classList.toggle('is-stuck', stuck);
    wasStuck = stuck;
  };
  let queued = false;
  const queue = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      update();
    });
  };
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
  queue();

  return {
    // switching tabs while stuck starts the new panel right under the bar, as on the source
    scrollToStart() {
      if (!sticky.classList.contains('is-stuck')) return;
      window.scrollTo({ top: naturalTop() });
    },
  };
}
