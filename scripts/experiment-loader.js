const PLUGIN = '../plugins/experimentation/src/index.js';

/**
 * Checks if the page has experiment, campaign or audience metadata.
 * @returns {boolean} True if experimentation is enabled, false otherwise.
 */
const isExperimentationEnabled = () => document.head.querySelector('[name^="experiment"],[name^="campaign-"],[name^="audience-"],[property^="campaign:"],[property^="audience:"]')
  || [...document.querySelectorAll('.section-metadata div')].some((d) => d.textContent.match(/Experiment|Campaign|Audience/i));

/**
 * Experience Workspace (DA canvas) edits the control page; never swap in a variant there.
 * @returns {boolean} True when rendered inside the DA authoring canvas.
 */
const isAuthoring = () => window.location.hostname.endsWith('.preview.da.live')
  || new URLSearchParams(window.location.search).has('quick-edit');

/**
 * Preview-only check; the plugin re-checks before showing the simulation UI.
 * @param {Object} config The experimentation configuration.
 * @returns {boolean} True on preview/dev hosts.
 */
const isPreview = (config) => {
  const { host, hostname, origin } = window.location;
  return hostname === 'localhost'
    || hostname.endsWith('.page')
    || (typeof config.isProd === 'function' && !config.isProd())
    || (config.prodHost && ![host, hostname, origin].includes(config.prodHost));
};

// Mirror the site consent (scripts/consent-check.js) into the plugin so experiments
// with "Experiment Requires Consent" only run for consenting visitors.
window.addEventListener('consent.update', async (event) => {
  try {
    const { updateUserConsent } = await import(PLUGIN);
    updateUserConsent(!!event.detail?.consented);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Failed to update experimentation consent:', error);
  }
});

/**
 * Loads the experimentation engine (eager). Swaps in the selected variant's content
 * before the page is decorated.
 * @param {Document} document The document object.
 * @param {Object} config The experimentation configuration.
 * @returns {Promise<void>}
 */
export async function runExperimentation(document, config) {
  if (isAuthoring()) return null;
  if (!isExperimentationEnabled()) {
    // answer the Sidekick simulation panel so it shows "no experiments" instead of hanging
    window.addEventListener('message', (event) => {
      if (event.data?.type === 'hlx:experimentation-get-config') {
        event.source.postMessage({
          type: 'hlx:experimentation-config',
          config: { experiments: [], audiences: [], campaigns: [] },
          source: 'no-experiments',
        }, '*');
      }
    });
    return null;
  }

  try {
    const { loadEager } = await import(PLUGIN);
    return loadEager(document, config);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Failed to load experimentation module (eager):', error);
    return null;
  }
}

const SIDEKICK_SELECTOR = 'aem-sidekick, helix-sidekick';

/**
 * Resolves once the AEM Sidekick is on the page. Never resolves for visitors without it.
 * @param {Document} document The document object.
 * @returns {Promise<void>}
 */
const whenSidekick = (document) => new Promise((resolve) => {
  if (document.querySelector(SIDEKICK_SELECTOR)) {
    resolve();
    return;
  }
  document.addEventListener('sidekick-ready', () => resolve(), { once: true });
  const observer = new MutationObserver(() => {
    if (document.querySelector(SIDEKICK_SELECTOR)) {
      observer.disconnect();
      resolve();
    }
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });
});

/**
 * Loads the simulation UI (lazy) once the Sidekick is present. No-op in production.
 * The plugin opens the hosted panel for ?experiment= deep links; waiting for the
 * Sidekick keeps that heavy third-party UI away from visitors and Lighthouse.
 * @param {Document} document The document object.
 * @param {Object} config The experimentation configuration.
 * @returns {Promise<void>}
 */
export async function runExperimentationLazy(document, config) {
  if (!isPreview(config)) return null;
  await whenSidekick(document);

  try {
    const { loadLazy } = await import(PLUGIN);
    return loadLazy(document, config);
  } catch (error) {
    // eslint-disable-next-line no-console
    console.error('Failed to load experimentation module (lazy):', error);
    return null;
  }
}
