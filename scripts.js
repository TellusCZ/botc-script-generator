const field = id => document.getElementById(id);
const sheet = field('sheet');
const tabs = [...document.querySelectorAll('[data-view]')];
const teams = {
  townsfolk: 'Měšťané', outsider: 'Podivíni', minion: 'Přisluhovači',
  demon: 'Démoni'
};
const phases = {
  dusk: { name: 'Soumrak', ability: 'Všichni hráči zavřou oči.', symbol: '☾' },
  minioninfo: { name: 'Informace pro přisluhovače', ability: 'Při 7 a více hráčích probuď přisluhovače a ukaž jim ostatní přisluhovače a démona.', symbol: '✦' },
  demoninfo: { name: 'Informace pro démona', ability: 'Při 7 a více hráčích probuď démona, ukaž mu přisluhovače a tři dobré postavy, které nejsou ve hře.', symbol: '✦' },
  dawn: { name: 'Úsvit', ability: 'Probuď všechny hráče.', symbol: '☀' }
};
const phaseIds = { DUSK: 'dusk', DAWN: 'dawn', MINION: 'minioninfo', DEMON: 'demoninfo' };
const viewNames = { script: 'Přehled postav', first: 'První noc', other: 'Další noci', jinx: 'Jinxy' };
const sample = [
  { id: '_meta', name: 'Trouble Brewing' },
  'washerwoman','librarian','investigator','chef','empath','fortuneteller','undertaker',
  'monk','ravenkeeper','virgin','slayer','soldier','mayor','butler','drunk','recluse',
  'saint','poisoner','spy','scarletwoman','baron','imp'
];
let catalog, result, logo, background;
let view = 'script';
let homebrew = new Map();
const normalized = id => Object.hasOwn(phaseIds, id) ? phaseIds[id] : String(id).trim().toLowerCase().replace(/[-_ ]/g, '');
const roleId = (id, roles) => {
  const clean = normalized(id);
  return !roles.has(clean) && clean.endsWith('cz') && roles.has(clean.slice(0, -2)) ? clean.slice(0, -2) : clean;
};
const parse = text => JSON.parse(text.replace(/^\uFEFF/, ''));
function el(tag, className, value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value != null) node.textContent = value;
  return node;
}
function status(message, error = false) {
  field('status').textContent = message;
  field('status').toggleAttribute('data-error', error);
}
function imageUrl(value) {
  const src = Array.isArray(value) ? value.find(Boolean) : value;
  if (typeof src !== 'string' || !src.trim()) return '';
  try {
    const url = new URL(src, location.href);
    return ['https:', 'http:', 'blob:'].includes(url.protocol) || /^data:image\//i.test(src) ? url.href : '';
  } catch {
    return '';
  }
}
function token(role) {
  const placeholder = el('span', 'token', role.symbol || role.name?.charAt(0) || '✦');
  placeholder.setAttribute('aria-hidden', 'true');
  const src = imageUrl(role.image);
  if (!src) return placeholder;
  const image = el('img');
  image.alt = '';
  image.addEventListener('error', () => image.replaceWith(placeholder), { once: true });
  image.src = src;
  return image;
}
function displayName(role) {
  return field('english-names').checked && role.nameEn && role.nameEn !== role.name
    ? role.name + ' (' + role.nameEn + ')'
    : role.name;
}
function emphasizeAbility(text) {
  const pattern = /(\[[^\[\]]*\]|(?<![\p{L}\p{N}])(?:Jednou za hru|Začínáš s informací|Každou noc)(?![\p{L}\p{N}])(?:\*)?)/giu;
  return String(text).split(pattern).map((part, index) =>
    index % 2 ? el('b', '', part) : document.createTextNode(part)
  );
}
function entry(role, text, { name = displayName(role), partners = [], highlightAbility = false } = {}) {
  const row = el('div', 'entry');
  const details = el('p');
  const good = ['townsfolk', 'outsider'].includes(role.team);
  const heading = el('strong', good ? 'good' : '', name);
  if (partners.length) {
    const icons = el('span', 'jinx-partners');
    for (const partner of partners) {
      const marker = el('span', 'jinx-partner');
      marker.title = 'Jinx s postavou ' + displayName(partner);
      marker.setAttribute('role', 'img');
      marker.setAttribute('aria-label', marker.title);
      marker.append(token(partner));
      icons.append(marker);
    }
    heading.classList.add('has-jinx');
    heading.replaceChildren(el('span', 'role-name', name), icons);
  }
  details.append(heading);
  if (highlightAbility) details.append(...emphasizeAbility(text ?? ''));
  else details.append(document.createTextNode(text ?? ''));
  row.append(token(role), details);
  return row;
}
function roleList(source, customRoles = homebrew) {
  if (!Array.isArray(source)) throw Error('Vstupní JSON musí obsahovat pole postav.');
  const roles = new Map(catalog.roles.map(role => [normalized(role.id), role]));
  for (const [id, role] of customRoles) roles.set(id, role);
  const picked = new Map();
  const missing = new Set();
  let meta = {};
  for (const item of source) {
    const role = typeof item === 'string' ? { id: item } : item;
    if (!role || typeof role.id !== 'string' || !role.id.trim()) throw Error('Každá položka potřebuje ID postavy.');
    if (role.id === '_meta') {
      meta = role;
      continue;
    }
    const id = roleId(role.id, roles);
    const base = roles.get(id);
    if (!base && !(role.name && role.team && typeof role.ability === 'string')) {
      missing.add(role.id);
      continue;
    }
    picked.set(id, customRoles.has(id) ? { ...base, id } : { ...base, ...role, id });
  }
  return { picked, missing, meta };
}
function nightRows(picked, meta, key) {
  const baseOrder = catalog.nights[key];
  const order = Array.isArray(meta[key]) ? meta[key].map(normalized) : baseOrder.map(normalized);
  if (!Array.isArray(meta[key])) {
    const last = order.lastIndexOf('dawn');
    const custom = [...picked.values()].filter(role => !order.includes(role.id) && Number(role[key]) > 0);
    custom.sort((a, b) => a[key] - b[key]);
    for (const role of custom) {
      // Numeric homebrew positions use the character-order scale, not a row number in the selected script.
      const next = order.findIndex(id => Number(picked.get(id)?.[key]) > Number(role[key]));
      order.splice(next >= 0 ? next : Math.max(0, last + order.length - baseOrder.length), 0, role.id);
    }
    const dawn = order.lastIndexOf('dawn');
    const unplaced = [...picked.values()].filter(role =>
      homebrew.has(role.id) && role[key + 'Reminder'] && !order.includes(role.id));
    order.splice(dawn < 0 ? order.length : dawn, 0, ...unplaced.map(role => role.id));
  }
  const phaseData = new Map(catalog.reminders.map(role => [normalized(role.id), { ...phases[normalized(role.id)], ...role }]));
  return [...new Set(order)].flatMap(id => {
    const role = picked.get(id);
    if (role) return homebrew.has(id) && !role[key + 'Reminder'] ? [] : [[role, role[key + 'Reminder']]];
    const phase = phaseData.get(id) ?? phases[id];
    if (!phase) return [];
    return [[phase, phase[key + 'Reminder'] ?? phases[id]?.ability]];
  });
}
const scriptSizeObserver = new ResizeObserver(() => {
  const area = sheet.querySelector('.script-area');
  const footer = sheet.querySelector('.script-night-legend')?.getBoundingClientRect();
  const bottom = area?.getBoundingClientRect().bottom;
  const exceedsPage = area && [...area.querySelectorAll('.entry > *, .team-label')].some(element => {
    const box = element.getBoundingClientRect();
    return box.bottom > bottom + 1 ||
      (footer && box.bottom > footer.top + 1 && box.top < footer.bottom &&
        box.right > footer.left && box.left < footer.right);
  });
  field('script-overflow').hidden = !exceedsPage;
});
function fitAuxiliaryPage(page = sheet) {
  const area = page.querySelector('.auxiliary-area');
  if (!area?.clientHeight) return;
  const content = area.firstElementChild;
  const scale = Math.min(1, area.clientHeight / Math.max(1, content.offsetHeight));
  content.style.transform = scale < 1 ? 'scale(' + scale + ')' : '';
}
const auxiliarySizeObserver = new ResizeObserver(() => fitAuxiliaryPage());
const printMedia = window.matchMedia('print');

function rememberPreviewSize() {
  if (printMedia.matches) return;
  const { width } = sheet.getBoundingClientRect();
  if (!width) return;
  const a4WidthInPixels = 210 * 96 / 25.4;
  sheet.style.setProperty('--preview-sheet-width', width + 'px');
  sheet.style.setProperty('--preview-sheet-vw', window.innerWidth / 100 + 'px');
  sheet.style.setProperty('--preview-print-scale', a4WidthInPixels / width);
  const narrowPreview = window.matchMedia('(max-width:560px)').matches;
  sheet.style.setProperty('--preview-role-columns', narrowPreview ? '1fr' : 'repeat(2,minmax(0,1fr))');
}
new ResizeObserver(rememberPreviewSize).observe(sheet);
window.addEventListener('resize', rememberPreviewSize);
window.addEventListener('beforeprint', () => {
  rememberPreviewSize();
  for (const page of field('print-pages').querySelectorAll('.sheet')) fitAuxiliaryPage(page);
  fitAuxiliaryPage();
});
window.addEventListener('afterprint', () => {
  clearPrintPackage();
  fitAuxiliaryPage();
});

let tornEdgeColor;
let tornEdgeImage;
function tornStripEdge(color) {
  if (color === tornEdgeColor) return tornEdgeImage;
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 1400;
  const context = canvas.getContext('2d');
  // Draw a fixed irregular silhouette so the preview and exported image use the same edge.
  const contour = new Path2D();
  for (let y = 0; y <= canvas.height; y += 7) {
    const x = 25 + 8 * Math.sin(y * .037) + 5 * Math.sin(y * .17) + 3 * Math.cos(y * .49);
    if (y === 0) contour.moveTo(x, y);
    else contour.lineTo(x, y);
  }
  const silhouette = new Path2D(contour);
  silhouette.lineTo(0, canvas.height);
  silhouette.lineTo(0, 0);
  silhouette.closePath();
  context.shadowColor = '#24131966';
  context.shadowBlur = 9;
  context.shadowOffsetX = 5;
  context.fillStyle = color;
  context.fill(silhouette);
  context.shadowColor = 'transparent';
  context.save();
  context.clip(silhouette);
  context.strokeStyle = '#ffffff52';
  context.lineWidth = 2.5;
  context.stroke(contour);
  context.restore();
  tornEdgeImage = 'url("' + canvas.toDataURL() + '")';
  tornEdgeColor = color;
  return tornEdgeImage;
}
function makeStrip(color, label = '') {
  const strip = el('div', 'script-strip');
  strip.style.setProperty('--strip-color', color);
  if (field('strip-style').value === 'torn') {
    strip.classList.add('torn');
    strip.style.setProperty('--torn-edge', tornStripEdge(color));
  }
  if (label) {
    strip.classList.add('auxiliary-strip');
    const caption = el('div', 'auxiliary-caption');
    caption.setAttribute('role', 'heading');
    caption.setAttribute('aria-level', '3');
    caption.setAttribute('aria-label', label);
    for (const letter of label) {
      const glyph = el('span', letter === ' ' ? 'caption-space' : '', letter);
      glyph.setAttribute('aria-hidden', 'true');
      caption.append(glyph);
    }
    strip.append(caption);
  } else {
    strip.setAttribute('aria-hidden', 'true');
  }
  return strip;
}
function bootleggerRules({ picked, meta }) {
  if (!picked.has('bootlegger') || !Array.isArray(meta.bootlegger)) return [];
  return meta.bootlegger.filter(rule => typeof rule === 'string' && rule.trim());
}
function appendBootleggerRules(content, project, outputView) {
  if (field('bootlegger-placement').value !== outputView) return false;
  const rules = bootleggerRules(project);
  if (!rules.length) return false;
  const section = el('section', 'bootlegger-rules');
  section.setAttribute('aria-label', 'Pravidla Bootleggera');
  const role = project.picked.get('bootlegger');
  for (const rule of rules) {
    const row = el('div', 'entry');
    row.append(token(role), el('p', '', rule.trim()));
    section.append(row);
  }
  content.append(section);
  return true;
}
function render() {
  field('background-upload-selected').hidden = !background;
  field('logo-size-control').hidden = !logo;
  field('logo-upload-selected').hidden = !logo;
  for (const id of ['accent', 'stripColor']) {
    field(id + '-value').value = field(id).value.toUpperCase();
  }
  scriptSizeObserver.disconnect();
  auxiliarySizeObserver.disconnect();
  field('script-overflow').hidden = true;
  const preview = result ?? { picked: new Map(), meta: {} };
  const { picked, meta } = preview;
  const jinxes = result ? [...activeJinxes(picked)] : [];
  field('jinx-size-control').hidden = !jinxes.length;
  field('bootlegger-placement-control').hidden = !bootleggerRules(preview).length;
  const { value: title } = field('title');
  const { value: author } = field('author');
  sheet.style.setProperty('--sheet-accent', field('accent').value);
  updateAppearanceValues();
  updateStripPicker();
  const selection = document.querySelector('input[name=paper]:checked');
  const backdrop = background || selection.dataset.image;
  sheet.style.backgroundImage = backdrop ? 'url("' + backdrop + '")' : '';
  sheet.dataset.view = view;
  const header = el('header', 'paper-header');
  const heading = el('h2', '', title.trim() || (result ? 'Script bez názvu' : ''));
  const isScript = view === 'script';
  const src = imageUrl(isScript ? logo || meta.logo : view === 'jinx' ? '' : logo);
  if (isScript && author.trim()) {
    heading.append(' ', el('span', 'script-author', '© ' + author.trim()));
  }
  if (isScript || src) {
    const titleGroup = el('div', 'script-title-group');
    if (src) titleGroup.append(token({ image: src, symbol: '✦' }));
    titleGroup.append(heading);
    header.append(titleGroup);
  } else {
    header.append(heading);
  }
  if (isScript) {
    const strip = makeStrip(field('stripColor').value);
    const area = el('div', 'script-area');
    const content = el('div', 'script-content');
    if (result || title.trim() || src || (isScript && author.trim())) content.append(header);
    appendBootleggerRules(content, preview, 'script');
    area.append(content);
    sheet.replaceChildren(strip, area);
    scriptSizeObserver.observe(area);
    scriptSizeObserver.observe(content);
    const grouped = groupRoles(picked.values());
    const partners = new Map(Array.from(picked.keys(), id => [id, []]));
    for (const { first, second } of jinxes) {
      partners.get(first.id).push(second);
      partners.get(second.id).push(first);
    }
    for (const team of new Set([...Object.keys(teams), ...grouped.keys()])) {
      if (!grouped.has(team)) continue;
      const group = el('section', 'team');
      group.dataset.team = team;
      const roles = el('div', 'roles');
      const characters = grouped.get(team);
      const midpoint = Math.ceil(characters.length / 2);
      for (const column of [characters.slice(0, midpoint), characters.slice(midpoint)]) {
        const list = el('div', 'role-column');
        list.append(...column.map(role => entry(role, role.ability, { partners: partners.get(role.id), highlightAbility: true })));
        roles.append(list);
      }
      const good = ['townsfolk', 'outsider'].includes(team);
      const separator = el('img', 'team-divider');
      separator.alt = '';
      separator.width = 1800;
      separator.height = 90;
      separator.src = good ? 'art/separator-blue.webp' : 'art/separator-red.webp';
      const label = el('h3', 'team-label', teams[team] || team);
      group.append(separator, label, roles);
      content.append(group);
    }
    const legend = el('img', 'script-night-legend');
    legend.src = 'art/except-first-night.webp';
    legend.alt = '*Kromě první noci';
    legend.width = 2048;
    legend.height = 391;
    sheet.append(legend);
    scriptSizeObserver.observe(legend);
  } else {
    const area = el('div', 'auxiliary-area');
    const content = el('div', 'auxiliary-content');
    if (result || title.trim() || src || (isScript && author.trim())) content.append(header);
    area.append(content);
    sheet.replaceChildren(makeStrip('#191719', viewNames[view]), area);
    if (!result) return;
    if (view === 'jinx') {
      const rows = jinxes.map(({ first, second, reason }) =>
        entry(first, reason, { name: displayName(first) + ' × ' + displayName(second) }));
      const hasRules = appendBootleggerRules(content, preview, 'jinx');
      content.append(...rows);
      if (!rows.length && !hasRules) content.append(el('p', '', 'Pro tento script nejsou v katalogu žádné jinxy.'));
    } else {
      const list = el('ol', 'night');
      for (const [role, text] of nightRows(picked, meta, view === 'first' ? 'firstNight' : 'otherNight')) {
        const li = el('li');
        li.append(entry(role, text));
        list.append(li);
      }
      content.append(list);
      if (!list.children.length) content.append(el('p', '', 'Pro tuto noc nejsou uvedeny žádné kroky.'));
    }
    fitAuxiliaryPage();
    auxiliarySizeObserver.observe(area);
    auxiliarySizeObserver.observe(content);
  }
}
function* activeJinxes(picked) {
  const seen = new Set();
  for (const group of catalog.jinxes) {
    const first = picked.get(roleId(group.id, picked));
    if (!first) continue;
    for (const jinx of group.jinx ?? []) {
      const second = picked.get(roleId(jinx.id, picked));
      if (!second) continue;
      const key = [first.id, second.id].sort().join('/');
      if (seen.has(key)) continue;
      seen.add(key);
      yield { first, second, reason: jinx.reason };
    }
  }
}
function groupRoles(roles) {
  const groups = new Map();
  for (const role of roles) {
    if (['fabled', 'loric', 'traveller', 'traveler'].includes(role.team)) continue;
    if (!groups.has(role.team)) groups.set(role.team, []);
    groups.get(role.team).push(role);
  }
  return groups;
}
function renderChecks(picked) {
  function count(id, visited = new Set()) {
    if (visited.has(id)) return 0;
    const group = Object.hasOwn(catalog.groups, id) ? catalog.groups[id] : null;
    if (!group) return Number(picked.has(normalized(id)));
    return group.reduce((total, member) => total + count(member, new Set([...visited, id])), 0);
  }
  const matches = groups => (groups.every(id => typeof id === 'string') ? [groups] : groups).every(group => [group].flat().some(id => count(id)));
  const items = [];
  for (const rule of catalog.rules) {
    if (rule.missing && matches(rule.missing)) continue;
    if (rule.present && !matches(rule.present)) continue;
    if (rule.count) {
      const { characters, gt, lt, eq } = rule.count;
      const total = characters.reduce((sum, id) => sum + count(id), 0);
      if ((gt != null && total <= gt) || (lt != null && total >= lt) || (eq != null && total !== eq)) continue;
    }
    const message = rule.error || rule.warning || rule.note;
    if (message) items.push(el('li', '', message.replace(/<[^>]*>/g, '')));
  }
  field('checks').hidden = !items.length;
  field('check-list').replaceChildren(...items);
}
function generate({ refreshMetadata = false } = {}) {
  try {
    const parsed = roleList(parse(field('source').value));
    if (!parsed.picked.size) throw Error(parsed.missing.size ? 'Neznámá ID: ' + [...parsed.missing].join(', ') : 'Přidej alespoň jednu postavu.');
    for (const [id, key] of [['title', 'name'], ['author', 'author']]) {
      const current = parsed.meta[key];
      if (refreshMetadata || !result || current !== result.meta[key]) {
        field(id).value = typeof current === 'string' ? current : '';
      }
    }
    result = parsed;
    render();
    renderChecks(parsed.picked);
    status(parsed.missing.size ? 'Vynechaná neznámá ID: ' + [...parsed.missing].join(', ') : 'Vygenerováno · ' + parsed.picked.size + ' postav', !!parsed.missing.size);
  } catch (error) {
    status(error instanceof SyntaxError ? 'Neplatný JSON. Zkontroluj uvozovky, čárky a závorky.' : error.message, true);
  }
}
function selectTab(tab) {
  for (const item of tabs) {
    item.setAttribute('aria-selected', String(item === tab));
    item.tabIndex = item === tab ? 0 : -1;
  }
  view = tab.dataset.view;
  sheet.setAttribute('aria-labelledby', tab.id);
  render();
}
for (const tab of tabs) {
  tab.addEventListener('click', () => selectTab(tab));
  tab.addEventListener('keydown', event => {
    const index = tabs.indexOf(tab);
    const next = { ArrowRight: tabs[(index + 1) % tabs.length], ArrowLeft: tabs[(index + tabs.length - 1) % tabs.length], Home: tabs[0], End: tabs.at(-1) }[event.key];
    if (!next) return;
    event.preventDefault();
    selectTab(next);
    next.focus();
  });
}
const sourceInput = field('source');
const sourceHighlight = field('source-highlight');

function syncSourceHighlightScroll() {
  sourceHighlight.scrollTop = sourceInput.scrollTop;
  sourceHighlight.scrollLeft = sourceInput.scrollLeft;
}

function sizeSourceHighlight() {
  sourceHighlight.style.width = sourceInput.clientWidth + 'px';
  syncSourceHighlightScroll();
}

function renderSourceHighlight() {
  const { value } = sourceInput;
  const content = document.createDocumentFragment();
  const tokenPattern = /"(?:[^"\\\r\n]|\\.)*"(\s*:)?|\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi;
  let end = 0;
  for (const match of value.matchAll(tokenPattern)) {
    const token = el('span', match[1] !== undefined ? 'json-key' : 'json-value');
    const separatorLength = match[1]?.length ?? 0;
    token.textContent = match[0].slice(0, match[0].length - separatorLength);
    content.append(value.slice(end, match.index), token);
    end = match.index + token.textContent.length;
  }
  content.append(value.slice(end) + '\u200b');
  sourceHighlight.replaceChildren(content);
  sourceInput.parentElement.toggleAttribute('data-highlighted', value.length > 0);
  sizeSourceHighlight();
}

sourceInput.addEventListener('input', renderSourceHighlight);
sourceInput.addEventListener('scroll', syncSourceHighlightScroll);
new ResizeObserver(sizeSourceHighlight).observe(sourceInput);
renderSourceHighlight();

function insertSource(text) {
  sourceInput.value = text;
  renderSourceHighlight();
  generate({ refreshMetadata: true });
}
field('upload').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  try { insertSource(await file.text()); }
  catch { status('Soubor se nepodařilo načíst.', true); }
  event.target.value = '';
});
field('sample').addEventListener('click', () => insertSource(JSON.stringify(sample, null, 2)));
field('generate').addEventListener('click', () => generate());
const appearanceRanges = {
  size: '--sheet-size',
  'icon-size': '--icon-size',
  'logo-size': '--logo-size',
  'jinx-size': '--jinx-size',
  'divider-before': '--divider-before',
  'divider-after': '--divider-after'
};
function updateAppearanceValues() {
  for (const [id, property] of Object.entries(appearanceRanges)) {
    const range = field(id);
    const { value, min, max } = range;
    const fill = (range.valueAsNumber - Number(min)) / (Number(max) - Number(min)) * 100;
    range.style.setProperty('--range-fill', fill + '%');
    const automatic = id === 'jinx-size' && value === '0';
    sheet.style.setProperty(property, automatic ? '' : value + 'px');
    field(id + '-value').value = automatic ? 'Podle textu' : value + ' px';
  }
}
for (const id of Object.keys(appearanceRanges)) field(id).addEventListener('input', updateAppearanceValues);
for (const id of ['title','author','accent','stripColor','strip-style','english-names','bootlegger-placement']) field(id).addEventListener('input', render);
const stripStyle = field('strip-style');
const stripPicker = field('strip-style-picker');
const stripChoices = [...stripPicker.querySelectorAll('[data-strip-style]')];
stripStyle.hidden = true;
stripPicker.parentElement.hidden = false;
function updateStripPicker() {
  const name = stripStyle.selectedOptions[0].textContent;
  field('strip-style-name').textContent = name;
  field('strip-style-swatch').src = 'art/strip-picker-' + stripStyle.value + '.webp';
  stripPicker.querySelector('summary').setAttribute('aria-label', 'Typ levého pruhu: ' + name);
  for (const choice of stripChoices) {
    choice.setAttribute('aria-pressed', String(choice.dataset.stripStyle === stripStyle.value));
  }
}
for (const choice of stripChoices) {
  choice.addEventListener('click', () => {
    stripStyle.value = choice.dataset.stripStyle;
    stripStyle.dispatchEvent(new Event('input'));
    stripPicker.open = false;
    stripPicker.querySelector('summary').focus();
  });
}
stripPicker.addEventListener('keydown', event => {
  if (event.key !== 'Escape' || !stripPicker.open) return;
  event.preventDefault();
  stripPicker.open = false;
  stripPicker.querySelector('summary').focus();
});
const paperOptions = [...document.querySelectorAll('input[name=paper]')];
function showPaperSelection(name) {
  const selection = field('paper-selection');
  selection.textContent = name;
  selection.title = name;
}
for (const option of paperOptions) {
  option.addEventListener('change', () => {
    if (background) URL.revokeObjectURL(background);
    background = '';
    field('background').value = '';
    showPaperSelection(option.labels[0].textContent.trim());
    render();
  });
}
for (const id of ['logo', 'background']) {
  field(id).addEventListener('change', event => {
    const file = event.target.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      status('Vyber obrázek.', true);
      event.target.value = '';
      return;
    }
    const value = URL.createObjectURL(file);
    if (id === 'logo') { if (logo) URL.revokeObjectURL(logo); logo = value; }
    else {
      if (background) URL.revokeObjectURL(background);
      background = value;
      showPaperSelection('Vlastní pozadí');
    }
    render();
  });
}
field('reset').addEventListener('click', () => {
  if (logo) URL.revokeObjectURL(logo);
  if (background) URL.revokeObjectURL(background);
  logo = background = '';
  paperOptions[0].checked = true;
  showPaperSelection(paperOptions[0].labels[0].textContent.trim());
  field('english-names').checked = false;
  field('bootlegger-placement').value = 'script';
  for (const id of Object.keys(appearanceRanges)) field(id).value = field(id).defaultValue;
  for (const [id, value] of Object.entries({ logo: '', background: '', accent: '#743732', stripColor: '#743732', 'strip-style': 'smooth' })) field(id).value = value;
  render();
});
const projectSettings = [
  'title', 'author', 'accent', 'stripColor', 'strip-style', 'script-copies', 'bootlegger-placement',
  ...Object.keys(appearanceRanges)
];

async function embedProjectImage(url) {
  if (!url || url.startsWith('data:')) return url || '';
  const blob = await (await fetch(url)).blob();
  return readImageData(blob);
}

function readImageData(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

async function verifyProjectImage(data) {
  if (data === '') return;
  if (typeof data !== 'string' || !/^data:image\/[a-z0-9.+-]+;base64,[a-z0-9+/=]+$/i.test(data)) {
    throw Error('Projekt obsahuje neplatný obrázek.');
  }
  const image = new Image();
  image.src = data;
  await image.decode();
}

function projectRoles(source, customRoles = homebrew) {
  if (typeof source !== 'string') throw Error('V projektu chybí JSON postav.');
  const parsed = roleList(parse(source), customRoles);
  if (!parsed.picked.size && !customRoles.size) throw Error('Projekt musí obsahovat alespoň jednu známou nebo vlastní postavu.');
  return parsed;
}

field('save-project').addEventListener('click', async () => {
  const button = field('save-project');
  button.disabled = true;
  try {
    const source = field('source').value;
    projectRoles(source);
    const settings = Object.fromEntries(projectSettings.map(id => [id, field(id).value]));
    if (!field('script-copies').checkValidity()) throw Error('Zadej platný počet kopií scriptu.');
    const project = {
      format: 'krvava-hodina-project',
      version: 1,
      source,
      homebrew: [...homebrew.values()],
      settings,
      paper: paperOptions.find(option => option.checked).value,
      englishNames: field('english-names').checked
    };
    [project.logo, project.background] = await Promise.all([embedProjectImage(logo), embedProjectImage(background)]);
    const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = el('a');
    link.href = url;
    link.download = (settings.title.trim() || 'krvava-hodina') + '.projekt.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
    status('Projekt je připravený ke stažení.');
  } catch (error) {
    status(error instanceof SyntaxError ? 'Před uložením oprav JSON postav.' : error.message, true);
  } finally {
    button.disabled = false;
  }
});

field('load-project').addEventListener('change', async event => {
  const input = event.target;
  const file = input.files[0];
  if (!file) return;
  input.disabled = true;
  try {
    const project = parse(await file.text());
    if (project?.format !== 'krvava-hodina-project' || project.version !== 1) {
      throw Error('Vyber soubor projektu vygenerovaný tímto webem.');
    }
    const customRoles = await loadHomebrew(project.homebrew ?? []);
    const parsed = projectRoles(project.source, customRoles);
    const paper = paperOptions.find(option => option.value === project.paper);
    if (!paper || typeof project.englishNames !== 'boolean') throw Error('Projekt obsahuje neplatné nastavení.');
    const settings = { 'bootlegger-placement': 'script', ...project.settings };
    for (const id of projectSettings) {
      const value = settings[id];
      const control = field(id).cloneNode(true);
      if (typeof value !== 'string') throw Error('Projekt obsahuje neplatné nastavení.');
      control.value = value;
      if (control.value !== value || !control.checkValidity()) throw Error('Projekt obsahuje neplatné nastavení.');
    }
    await Promise.all([verifyProjectImage(project.logo), verifyProjectImage(project.background)]);

    if (logo) URL.revokeObjectURL(logo);
    if (background) URL.revokeObjectURL(background);
    logo = project.logo;
    background = project.background;
    field('logo').value = '';
    field('background').value = '';
    sourceInput.value = project.source;
    renderSourceHighlight();
    for (const id of projectSettings) field(id).value = settings[id];
    paper.checked = true;
    showPaperSelection(background ? 'Vlastní pozadí' : paper.labels[0].textContent.trim());
    field('english-names').checked = project.englishNames;
    homebrew = customRoles;
    resetHomebrewForm();
    renderHomebrewList();
    result = parsed;
    render();
    renderChecks(parsed.picked);
    status(parsed.missing.size ? 'Projekt načten. Neznámá ID: ' + [...parsed.missing].join(', ') : 'Projekt načten.', !!parsed.missing.size);
  } catch (error) {
    status(error instanceof SyntaxError ? 'Soubor projektu není platný JSON.' : error.message, true);
  } finally {
    input.value = '';
    input.disabled = false;
  }
});
const editorTabs = [field('edit-script-tab'), field('edit-homebrew-tab')];
function selectEditorTab(selected) {
  for (const tab of editorTabs) {
    const active = tab === selected;
    tab.setAttribute('aria-selected', String(active));
    tab.tabIndex = active ? 0 : -1;
    field(tab.getAttribute('aria-controls')).hidden = !active;
  }
}
for (const tab of editorTabs) {
  tab.addEventListener('click', () => selectEditorTab(tab));
  tab.addEventListener('keydown', event => {
    const next = { ArrowLeft: editorTabs.find(item => item !== tab), ArrowRight: editorTabs.find(item => item !== tab), Home: editorTabs[0], End: editorTabs[1] }[event.key];
    if (!next) return;
    event.preventDefault();
    selectEditorTab(next);
    next.focus();
  });
}

const homebrewFields = ['id', 'name', 'nameEn', 'ability', 'firstNightReminder', 'otherNightReminder', 'team'];
const homebrewImage = field('hb-image');
const homebrewImagePreview = field('hb-image-preview');
let editingHomebrewId = '';
let homebrewPreviewUrl = '';

function updateHomebrewImagePreview() {
  if (homebrewPreviewUrl) URL.revokeObjectURL(homebrewPreviewUrl);
  const file = homebrewImage.files[0];
  homebrewPreviewUrl = file ? URL.createObjectURL(file) : '';
  const image = homebrewPreviewUrl || homebrew.get(editingHomebrewId)?.image;
  homebrewImagePreview.hidden = !image;
  if (image) homebrewImagePreview.src = image;
  else homebrewImagePreview.removeAttribute('src');
}

homebrewImage.addEventListener('change', updateHomebrewImagePreview);
homebrewImagePreview.addEventListener('error', () => { homebrewImagePreview.hidden = true; });
function validateHomebrew(role, existing, editing = '') {
  if (!homebrewFields.every(key => typeof role?.[key] === 'string')) throw Error('Neplatná data Homebrew postavy.');
  const id = normalized(role.id);
  if (!/^[a-z0-9_-]+$/i.test(role.id) || !id || role.id.toLowerCase() === '_meta') throw Error('Zadej platné ID postavy.');
  if (Object.hasOwn(phases, id) || Object.hasOwn(phaseIds, role.id.toUpperCase()) ||
      catalog.roles.some(entry => normalized(entry.id) === id)) throw Error('Toto ID už používají herní data.');
  if (existing.has(id) && id !== editing) throw Error('Homebrew postava s tímto ID už existuje.');
  if (!role.name.trim() || !role.ability.trim() || !Object.hasOwn(teams, role.team) || !role.image) {
    throw Error('Vyplň název, schopnost, příslušnost a ikonu.');
  }
  return id;
}
async function loadHomebrew(roles) {
  if (!Array.isArray(roles)) throw Error('Projekt obsahuje neplatný seznam Homebrew postav.');
  const customRoles = new Map();
  for (const role of roles) {
    const id = validateHomebrew(role, customRoles);
    await verifyProjectImage(role.image);
    customRoles.set(id, { ...Object.fromEntries(homebrewFields.map(key => [key, role[key]])), image: role.image });
  }
  return customRoles;
}
function resetHomebrewForm() {
  editingHomebrewId = '';
  field('homebrew-form').reset();
  field('hb-id').readOnly = false;
  homebrewImage.required = true;
  updateHomebrewImagePreview();
  field('homebrew-save').textContent = 'Přidat postavu';
  field('homebrew-save').classList.add('art-add-character');
  field('homebrew-cancel').hidden = true;
}
function renderHomebrewList() {
  const list = field('homebrew-list');
  list.replaceChildren();
  for (const [id, role] of homebrew) {
    const item = el('li');
    const edit = el('button', '', 'Upravit');
    edit.type = 'button';
    edit.setAttribute('aria-label', 'Upravit postavu ' + role.name);
    edit.addEventListener('click', () => {
      editingHomebrewId = id;
      for (const key of homebrewFields) field('hb-' + key).value = role[key];
      field('hb-id').readOnly = true;
      homebrewImage.value = '';
      homebrewImage.required = false;
      updateHomebrewImagePreview();
      field('homebrew-save').textContent = 'Uložit změny';
      field('homebrew-save').classList.remove('art-add-character');
      field('homebrew-cancel').hidden = false;
      field('hb-name').focus();
    });
    item.append(token(role), el('span', '', role.name + ' (' + role.id + ')'), edit);
    list.append(item);
  }
}
field('homebrew-cancel').addEventListener('click', resetHomebrewForm);
field('homebrew-form').addEventListener('submit', async event => {
  event.preventDefault();
  const button = field('homebrew-save');
  if (button.disabled || !catalog) return;
  button.disabled = true;
  try {
    const editing = editingHomebrewId;
    const role = Object.fromEntries(homebrewFields.map(key => [key, field('hb-' + key).value.trim()]));
    const image = homebrewImage.files[0];
    role.image = image ? await readImageData(image) : homebrew.get(editing)?.image;
    const id = validateHomebrew(role, homebrew, editing);
    await verifyProjectImage(role.image);
    homebrew.set(id, role);
    resetHomebrewForm();
    renderHomebrewList();
    generate();
    field('homebrew-status').textContent = 'Postava ' + role.name + ' je připravená. Pro zachování změn ulož projekt.';
  } catch (error) {
    field('homebrew-status').textContent = error.message || 'Ikonu se nepodařilo načíst.';
  } finally {
    button.disabled = false;
  }
});
let printScriptUrl;
function clearPrintPackage() {
  document.body.classList.remove('printing-package');
  field('print-pages').replaceChildren();
  if (printScriptUrl) URL.revokeObjectURL(printScriptUrl);
  printScriptUrl = undefined;
  field('print-all').disabled = false;
}
async function preparePrintPages(copies) {
  const sheets = document.createDocumentFragment();
  const originalView = view;
  const outputViews = ['script', 'first', 'other'];
  const printBootleggerOnJinxPage = field('bootlegger-placement').value === 'jinx' && bootleggerRules(result).length;
  if (printBootleggerOnJinxPage || !activeJinxes(result.picked).next().done) outputViews.push('jinx');
  try {
    for (const outputView of outputViews) {
      view = outputView;
      render();
      let page;
      const isScript = outputView === 'script';
      if (isScript) {
        printScriptUrl = URL.createObjectURL(await renderPreviewPng());
        page = el('img', 'print-script-image');
        page.alt = viewNames.script;
        page.src = printScriptUrl;
        await page.decode();
      } else {
        page = sheet.cloneNode(true);
        for (const attribute of ['id', 'role', 'aria-labelledby']) page.removeAttribute(attribute);
      }
      const count = isScript ? copies : 1;
      for (let index = 0; index < count; index++) {
        const printPage = el('div', 'print-page');
        printPage.append(page.cloneNode(true));
        sheets.append(printPage);
      }
    }
  } finally {
    view = originalView;
    render();
  }
  return sheets;
}
field('copies-decrease').addEventListener('click', () => field('script-copies').stepDown());
field('copies-increase').addEventListener('click', () => field('script-copies').stepUp());
field('print-package').addEventListener('submit', async event => {
  event.preventDefault();
  if (!result || field('print-all').disabled) return;
  const copies = field('script-copies').valueAsNumber;
  field('print-all').disabled = true;
  try {
    const pages = field('print-pages');
    rememberPreviewSize();
    pages.append(await preparePrintPages(copies));
    await document.fonts.ready;
    await Promise.all([...pages.querySelectorAll('img')].map(img => img.decode().catch(() => {})));
    for (const page of pages.querySelectorAll('.sheet')) fitAuxiliaryPage(page);
    document.body.classList.add('printing-package');
    window.print();
  } catch {
    clearPrintPackage();
    status('Společný tisk se nepodařilo připravit.', true);
  }
});
field('print').addEventListener('click', async () => {
  if (!result) return;
  await document.fonts.ready;
  await Promise.all([...sheet.querySelectorAll('img')].map(img => img.decode().catch(() => {})));
  rememberPreviewSize();
  window.print();
});
async function renderPreviewPng() {
  await document.fonts.ready;
  await Promise.all([...sheet.querySelectorAll('img')].map(img => img.decode().catch(() => {})));
  fitAuxiliaryPage();
  const { width, height } = sheet.getBoundingClientRect();
  const canvas = el('canvas');
  canvas.width = 2100;
  canvas.height = 2970;
  await window.html2canvas(sheet, {
    canvas,
    width,
    height,
    scale: canvas.width / width,
    useCORS: true
  });
  const blob = await new Promise(resolve => canvas.toBlob(resolve));
  if (!blob) throw Error();
  return blob;
}
field('png').addEventListener('click', async () => {
  if (!result) return;
  field('png').disabled = true;
  try {
    const url = URL.createObjectURL(await renderPreviewPng());
    const link = el('a');
    link.href = url;
    link.download = (field('title').value.trim() || 'script') + '-' + view + '.png';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  } catch {
    status('PNG se nepodařilo vytvořit. Zkus Tisk / PDF.', true);
  } finally {
    field('png').disabled = false;
  }
});
render();
try {
  const response = await fetch('catalog.json');
  if (!response.ok) throw Error();
  catalog = await response.json();
  if (field('source').value.trim()) generate();
} catch {
  status('Katalog postav se nepodařilo načíst. Obnov stránku.', true);
}
