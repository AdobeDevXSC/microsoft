/*
 * Tabs
 * Pill tabs that switch between whole page sections, so a panel can hold any blocks
 * (for example live product grids).
 *
 * Authoring:
 *   - the Tabs block: one row per tab label (a bold label marks the initially selected tab;
 *     otherwise the first tab is selected)
 *   - each panel is a later section whose Section Metadata has `tab | <label>`; several
 *     sections may share a label and form one panel
 *
 * ARIA tabs pattern (roving tabindex, arrow/Home/End keys). The URL hash (`#surface-deals`)
 * selects a tab on load and when a link to it is followed.
 *
 * On store product pages (store-pdp) the folder variant's section is a sticky bar with the
 * product summary (scripts/store-sticky-tabs.js), as on microsoft.com.
 */
import { toClassName } from '../../scripts/aem.js';
import initStickyTabs from '../../scripts/store-sticky-tabs.js';

let instance = 0;

export default function decorate(block) {
  instance += 1;
  const main = block.closest('main') || document;
  const labels = [...block.children]
    .map((row) => ({ text: row.textContent.trim(), bold: !!row.querySelector('strong, b') }))
    .filter((l) => l.text);

  const sections = [...main.querySelectorAll('div.section[data-tab]')];
  const tablist = document.createElement('div');
  tablist.className = 'tabs-list';
  tablist.setAttribute('role', 'tablist');

  const tabs = [];
  const panels = [];
  labels.forEach((label, i) => {
    const id = toClassName(label.text);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'tabs-tab';
    button.id = id;
    button.textContent = label.text;
    button.setAttribute('role', 'tab');
    button.setAttribute('aria-controls', `tabs-${instance}-panel-${i}`);
    tablist.append(button);
    tabs.push(button);

    const own = sections.filter((s) => toClassName(s.dataset.tab) === id);
    own.forEach((s, j) => {
      s.classList.add('tabs-panel');
      s.setAttribute('role', 'tabpanel');
      s.setAttribute('aria-labelledby', id);
      if (j === 0) s.id = `tabs-${instance}-panel-${i}`;
    });
    panels.push(own);
  });

  const select = (index, focus = false) => {
    tabs.forEach((tab, i) => {
      const selected = i === index;
      tab.setAttribute('aria-selected', String(selected));
      tab.tabIndex = selected ? 0 : -1;
      panels[i].forEach((s) => { s.hidden = !selected; });
    });
    if (focus) tabs[index].focus();
  };

  let sticky = null;
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => {
      select(i);
      sticky?.scrollToStart();
      window.history.replaceState(null, '', `#${tab.id}`);
    });
  });
  tablist.addEventListener('keydown', (e) => {
    const current = tabs.indexOf(document.activeElement);
    if (current < 0) return;
    let next = -1;
    if (e.key === 'ArrowRight') next = (current + 1) % tabs.length;
    if (e.key === 'ArrowLeft') next = (current - 1 + tabs.length) % tabs.length;
    if (e.key === 'Home') next = 0;
    if (e.key === 'End') next = tabs.length - 1;
    if (next >= 0) {
      e.preventDefault();
      select(next, true);
    }
  });

  const fromHash = () => tabs.findIndex((t) => `#${t.id}` === window.location.hash);
  window.addEventListener('hashchange', () => {
    const i = fromHash();
    if (i >= 0) {
      select(i);
      tablist.scrollIntoView({ block: 'start' });
    }
  });

  const hashed = fromHash();
  const bold = labels.findIndex((l) => l.bold);
  select(hashed >= 0 ? hashed : Math.max(bold, 0));
  block.replaceChildren(tablist);

  // store product pages: folder tabs stick to the top with the product summary (microsoft.com)
  const section = block.closest('.section');
  if (block.classList.contains('folder') && document.body.classList.contains('store-pdp')
    && section && main.querySelector('.product-details')) {
    sticky = initStickyTabs({ sticky: section, host: block });
  }
}
