# Your Project's Title...
Your project's description...

## Environments
- Preview: https://main--microsoft--AdobeDevXSC.aem.page/
- Live: https://main--microsoft--AdobeDevXSC.aem.live/

## Documentation

Before using the aem-boilerplate, we recommend you to go through the documentation on https://www.aem.live/docs/ and more specifically:
1. [Developer Tutorial](https://www.aem.live/developer/tutorial)
2. [The Anatomy of a Project](https://www.aem.live/developer/anatomy-of-a-project)
3. [Web Performance](https://www.aem.live/developer/keeping-it-100)
4. [Markup, Sections, Blocks, and Auto Blocking](https://www.aem.live/developer/markup-sections-blocks)

## Installation

```sh
npm i
```

## Linting

```sh
npm run lint
```

## Local development

1. Create a new repository based on the `aem-boilerplate` template
1. Add the [AEM Code Sync GitHub App](https://github.com/apps/aem-code-sync) to the repository
1. Install the [AEM CLI](https://github.com/adobe/helix-cli): `npm install -g @adobe/aem-cli`
1. Start AEM Proxy: `aem up` (opens your browser at `http://localhost:3000`)
1. Open the `microsoft` directory in your favorite IDE and start coding :)

## Commerce Catalog authoring extension

The [Experience Workspace Commerce Catalog plugin](https://github.com/markszulc/ew-ext-commerce)
is vendored in `tools/commerce-catalog/` from commit
`326688e7f2cf47e96b035a36600af8b9357ef125`, including its prebuilt Spectrum bundle.
No additional dependencies or site build step are required. The upstream files
are excluded from site JavaScript linting; `src/` is retained for reference but
is not served. Other tools remain excluded from delivery.

To enable it, open the [site config](https://da.live/config#/AdobeDevXSC/microsoft/)
and add these rows to the `library` tab (leave the production `ref` cell empty):

| title | path | ref |
| --- | --- | --- |
| Commerce Catalog | https://main--microsoft--AdobeDevXSC.aem.live/tools/commerce-catalog/commerce-catalog.html | |
| Commerce Catalog (local) | http://localhost:3000/tools/commerce-catalog/commerce-catalog.html | local |

After the code is deployed, edit a document and choose **Library > Commerce Catalog**.
The plugin reads the endpoint and catalog headers from this site's `config.json`;
no separate catalog credentials need to be added to the plugin.
For unmerged code, temporarily use
`https://lamont-adobe-commerce-extension--microsoft--AdobeDevXSC.aem.page/tools/commerce-catalog/commerce-catalog.html`
as the library path. For local development, run `npm start` and open
`https://da.live/edit?ref=local#/AdobeDevXSC/microsoft/index`.

Add a `commerce-templates` tab with these `name` and `template` columns to offer
insert formats supported by this site:

| name | template |
| --- | --- |
| SKU | `{{sku}}` |
| Product link | `<p><a href="/products/{{urlKey}}/{{sku}}">{{name}}</a></p>` |

The upstream **Commerce Card block** format (`cards-commerce`, one SKU per row) is
implemented in `blocks/cards-commerce`: it loads each product live and renders it with the
`cards-content` card design (pass variants through, e.g. `cards-commerce (benefits)`; the
default look is `trade-in`). The `product-teaser` format has no implementation, so use the
other formats instead of it.
Authors can also override the connection and templates in the plugin's settings;
overrides are saved only in their browser.

To update the extension, copy `tools/commerce-catalog/` from the chosen upstream
commit, including `vendor/spectrum.js`, and update the revision recorded above.
If rebuilding Spectrum is necessary, do so in the upstream project rather than
adding its build dependencies here.
