'use strict';

function lucideIconSource(name, color, icons = globalThis.officeLucideIcons) {
  if (typeof name !== 'string' || !/^[a-z\d-]{1,64}$/.test(name) || !icons || !Object.hasOwn(icons, name)) return null;
  const stroke = typeof color === 'string' && /^#[a-f\d]{6}$/i.test(color) ? color : '#5782AD';
  const tags = {
    path: ['d'], circle: ['cx', 'cy', 'r'], rect: ['x', 'y', 'width', 'height', 'rx', 'ry'],
    line: ['x1', 'y1', 'x2', 'y2'], ellipse: ['cx', 'cy', 'rx', 'ry'], polyline: ['points'], polygon: ['points'],
  };
  let body = '';
  for (const [tag, attributes] of icons[name]) {
    if (!Object.hasOwn(tags, tag)) return null;
    let markup = '<' + tag;
    for (const [attribute, value] of Object.entries(attributes)) {
      const safe = attribute === 'fill' ? ['none', 'currentColor'].includes(value)
        : tags[tag].includes(attribute) && (attribute === 'd' ? /^[AaCcHhLlMmQqSsTtVvZzEe\d ,.\-+]+$/ : /^[Ee\d ,.\-+]+$/).test(value);
      if (!safe) return null;
      markup += ` ${attribute}="${value}"`;
    }
    body += markup + '/>';
  }
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 24 24" color="${stroke}" fill="none" stroke="${stroke}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`,
  );
}

if (typeof module !== 'undefined' && module.exports) module.exports = lucideIconSource;
else globalThis.officeLucideIconSource = lucideIconSource;
