# Product Nav (Xbox) Plan

## Goal
Build a second nav for Xbox product pages that matches the header on https://www.microsoft.com/en-us/d/xbox-nano-controller/8wg5vqp0x4g3. The current nav stays the default for every other page. The Microsoft logo, All Microsoft, Search, Cart and Sign in work the same way in both navs. Only the links next to the logo and the bar under the header are different.

## What the source header shows (desktop, 1440px)
| Area | Source |
|---|---|
| **Main bar** (white, 54px tall) | <ul><li>Microsoft logo, then the site name **XBOX Gaming**</li><li>**Consoles**, **Accessories**, **Games and Game Pass** and **New and featured** each open a menu when clicked</li><li>**Support** is a plain link, and **More** collects items that don't fit</li><li>On the right: **All Microsoft**, **Search**, **Cart**, **Sign in** and the **ME** account button</li></ul> |
| **Bar under the header** | Green (#107c10), white text: "Gift with confidence—return almost any physical product by Jan 31, 2027 for a full refund. **Exclusions apply.\***", which links to the store returns page. This bar has **no close button**, unlike the purple Cyber Week bar. |
| **White promo banner** ("Shop deals" / "No Thanks") | Only some visitors see it. It's left out, as with the current nav. |

I couldn't see what's inside the four menus yet: they only open on a real click, and an automated browser can't open them on the source. I'll read their links from the page code while building, and compare them with the source by hand, the same way I did for the current nav.

## Decisions so far
- **Which pages:** Xbox product pages only. A page gets the Xbox nav by setting **`nav`** to `/nav-product` in its page metadata. The Xbox Nano Controller page gets this setting.
- **Pages that stay on the current nav:**
  - the Surface Laptop Ultra page
  - the shared product page that every catalog product link (`/products/...`) uses
  - all other pages
- **Name:** the new nav is its own page, `/nav-product`, next to the existing `/nav`. Authors edit it the same way.
- **Changes stay local:** committing, opening a pull request, uploading to Document Authoring and previewing happen only when you ask.

## Code changes
| Need | Plan |
|---|---|
| **Choosing the nav** | The header reads the page's `nav` metadata (standard Edge Delivery behaviour) and falls back to `/nav`. Local preview and Document Authoring are both handled, as they are now. |
| **Menus on the site links** | The site links next to the logo are plain links today. A site link that has a nested list in the nav document becomes a button that opens a dropdown panel. It closes on Escape or a click outside, and only one panel is open at a time. On mobile, these links become accordions in the site-name row. "More" keeps working. |
| **Site name next to the logo** | "XBOX Gaming" comes from a second link in the brand section. It shows on desktop and becomes the label of the site-name row on mobile. If the brand section has no second link, nothing changes for the current nav. |
| **Green bar without a close button** | The bar takes its colour from a style on its nav section: the default stays purple, and `green` gives #107c10. The close button appears only when the nav document gives it a label, so the returns bar has none. |
| **Styles** | Kept inside the header block, using the existing light theme. Font sizes and spacing of the menus are copied from the source. |

The current `/nav` and the Cyber Week bar must look and work exactly as they do now. I'll recheck them after every change.

## Content and import
- **The nav importer gets an output setting**, so it can write `content/nav-product.plain.html` from the Xbox product URL:
  - an `urls-nav-product.txt` list with that URL
  - the brand section with the site name
  - the site links, each with its menu list
  - the green returns bar
  - the All Microsoft menu and tools, same as before
- **Importing `/nav` still works the same way.**
- **The Xbox Nano Controller page** gets `nav: /nav-product` in its metadata. That page's import script will also set it, so a re-import keeps the setting.

## Checks
- **Desktop (1440px) and mobile (375px)**, compared with the source:
  - the bar, the site name, each menu panel, the green bar, and the More overflow
- **Behaviour:**
  - only one panel open at a time
  - Escape and clicking outside close panels
  - keyboard focus moves through the links
  - mobile accordions open and close
- **Regression check on the current nav**, using:
  - the Cyber Week and Black Friday pages
  - the Surface Laptop Ultra page
  - a catalog product page
- **Code checks:** lint for scripts and styles, plus the Document Authoring editor CSS check on changed files.

## Checklist
- [ ] Capture the source Xbox header: links, the contents of each menu from the page code, the green bar text and link, and spacing and colours at desktop and mobile widths
- [ ] Update the header to load the nav named in the page's `nav` metadata, falling back to `/nav`
- [ ] Add dropdown menus to the site links (desktop panels, mobile accordions), keeping "More" working
- [ ] Add the site name next to the logo from the brand section
- [ ] Let the bar under the header take a colour style and leave out the close button when no label is set
- [ ] Extend the nav importer with an output path and import `/nav-product` from the Xbox product URL
- [ ] Set `nav: /nav-product` on the Xbox Nano Controller page and in its import script
- [ ] Compare the new nav with the source at desktop and mobile widths, and fix any differences
- [ ] Recheck the current nav on the Cyber Week, Black Friday, Surface Laptop Ultra and catalog product pages
- [ ] Run lint and the editor CSS check on all changed files
- [ ] Summarize what changed (local only) and anything left to do

> **Possible follow-up:** catalog product links (`/products/...`) all use one shared product page, so they all get the same nav. To give Xbox catalog products the Xbox nav automatically, the header would have to pick the nav from the product's category. That needs extra code, so I've left it out of this plan.

> Running this plan requires Execute mode.
