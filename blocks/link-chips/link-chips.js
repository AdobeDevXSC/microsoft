/*
 * Link Chips
 * A centered, wrapping row of small rounded links ("XBOX Design Lab", "Surface deals", ...).
 * Authoring: any number of rows/cells, each holding one or more links; other text is ignored.
 */
export default function decorate(block) {
  const links = [...block.querySelectorAll('a[href]')];
  const list = document.createElement('ul');
  list.className = 'link-chips-list';
  links.forEach((a) => {
    const li = document.createElement('li');
    const link = document.createElement('a');
    link.href = a.href;
    link.textContent = a.textContent.trim();
    link.className = 'link-chips-chip';
    if (a.title && a.title !== link.textContent) link.title = a.title;
    li.append(link);
    list.append(li);
  });
  block.replaceChildren(list);
  if (!links.length) block.hidden = true;
}
