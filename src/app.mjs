import { createDraft, markdown, CATEGORY, CONDITION, processBrowserPhoto } from './offline.mjs';
import { reviewItems } from './review.mjs';
import './style.css';
const $ = (id) => document.getElementById(id);
const el = (tag, text = '', attrs = {}) => {
  const e = document.createElement(tag);
  e.textContent = text;
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  return e;
};
const option = (id, t) => el('option', t, { value: id });
const currencies = ['CNY', 'USD', 'HKD', 'EUR', 'GBP', 'JPY', 'SGD', 'VND', 'AUD', 'CAD', 'KRW'];
Object.entries(CATEGORY).forEach(([id, v]) => $('category').append(option(id, v.join(' / '))));
Object.entries(CONDITION).forEach(([id, v]) => $('condition').append(option(id, v[0])));
currencies.forEach((v) => $('currency').append(option(v, v)));
let draft = null,
  lang = 'zh',
  photos = [],
  active = -1,
  processing = false,
  epoch = 0;
const groups = {
  specs: '规格',
  functions: '测试',
  accessories: '物品',
  defects: '瑕疵',
};
const rows = {};
const factMap = new Map();
function field(label, value = '', type = 'text') {
  let l = el('label', label),
    i = el('input', '', { type, placeholder: '未填写' });
  i.value = value ?? '';
  if (type === 'text') i.maxLength = 5000;
  l.append(i);
  return [l, i];
}
function checked(label, value = false) {
  let l = el('label', '', { class: 'check' }),
    i = el('input', '', { type: 'checkbox' });
  i.checked = value;
  l.append(i, document.createTextNode(label));
  return [l, i];
}
function makeFact(title, data = {}) {
  let box = el('div', '', { class: 'fact' });
  let [l, v] = field(title, data.value);
  let d = el('details', '', { class: 'localizations' });
  d.append(el('summary', '双语'));
  let [zl, z] = field('中文', data.zh),
    [enl, en] = field('English', data.en);
  d.append(zl, enl);
  let [cl, c] = checked('已确认', data.confirmed);
  c.setAttribute('aria-label', '已确认' + title);
  d.querySelector('summary').setAttribute('aria-label', title + '的中英文表述（可选）');
  box.append(l, cl, d);
  for (const input of [v, z, en])
    input.addEventListener('input', () => {
      c.checked = false;
    });
  return {
    box,
    get: () => ({ value: v.value, zh: z.value, en: en.value, confirmed: c.checked }),
    inputs: [v, z, en, c],
  };
}
function makeIdentity(data = {}) {
  $('identity').replaceChildren();
  for (const [key, title] of [
    ['brand', '品牌'],
    ['model', '型号'],
  ]) {
    let f = makeFact(title, data[key] || {});
    factMap.set(key, f);
    $('identity').append(f.box);
  }
  $('notes').replaceChildren();
  let f = makeFact('补充说明', data.notes || {});
  factMap.set('notes', f);
  $('notes').append(f.box);
}
function addRow(key, data = {}, focus = false) {
  let container = rows[key],
    box = el('div', '', { class: 'fact' }),
    header = el('div', '', { class: 'row-head' }),
    remove = el('button', '移除', { type: 'button' });
  header.append(el('b', key === 'market' ? '价格记录' : '记录'), remove);
  box.append(header);
  let get;
  if (key === 'specs') {
    let a = makeFact('规格名称', data.name || {}),
      b = makeFact('规格数值', data.value || {});
    box.append(a.box, b.box);
    get = () => ({ name: a.get(), value: b.get(), confirmed: a.get().confirmed && b.get().confirmed });
  } else if (key === 'market') {
    let [l, a] = field('金额', data.amount, 'number'),
      c = el('select');
    currencies.forEach((v) => c.append(option(v, v)));
    c.value = data.currency || 'CNY';
    let cl = el('label', '货币');
    cl.append(c);
    let [dl, d] = field('日期', data.date, 'date'),
      [sl, s] = field('来源', data.source),
      [kl, k] = checked('可比商品', data.comparable),
      [vl, v] = checked('已确认记录', data.confirmed);
    box.append(l, cl, dl, sl, kl, vl);
    for (const input of [a, c, d, s, k])
      input.addEventListener('input', () => {
        v.checked = false;
      });
    get = () => ({
      amount: Number(a.value),
      currency: c.value,
      date: d.value,
      source: s.value,
      confirmed: v.checked,
      comparable: k.checked,
    });
  } else {
    let f = makeFact(key === 'functions' ? '测试项' : key === 'defects' ? '具体瑕疵' : '物品名称', data);
    box.append(f.box);
    if (key === 'functions') {
      let s = el('select');
      [
        ['not_tested', '未测试'],
        ['passed', '测试通过'],
        ['failed', '测试未通过'],
      ].forEach(([v, t]) => s.append(option(v, t)));
      s.value = data.result || 'not_tested';
      s.addEventListener('input', () => {
        f.inputs[3].checked = false;
      });
      let l = el('label', '测试结果');
      l.append(s);
      f.box.firstChild.after(l);
      get = () => ({ ...f.get(), result: s.value });
    } else get = f.get;
  }
  box.getValue = get;
  remove.onclick = () => {
    box.remove();
    refresh();
  };
  container.append(box);
  if (focus) box.querySelector('input')?.focus();
  refresh();
}
for (const [k, t] of Object.entries(groups)) {
  const list = el('div');
  const add = el('button', '＋ 添加' + t, { type: 'button', class: 'add' });
  rows[k] = list;
  add.onclick = () => addRow(k, {}, true);
  $(k).append(list, add);
}
rows.market = $('market');
document.querySelector('[data-add=market]').onclick = () => addRow('market', {}, true);
function values() {
  return {
    category: $('category').value,
    brand: factMap.get('brand').get(),
    model: factMap.get('model').get(),
    condition: { id: $('condition').value, confirmed: $('condition-confirmed').checked },
    notes: factMap.get('notes').get(),
    ...Object.fromEntries(
      Object.keys(rows).map((k) => [k, [...rows[k].children].map((r) => r.getValue())]),
    ),
    inspected: $('inspected').checked,
    defectAssessment: $('assessment').value,
    defectConfirmed: $('defect-confirmed').checked,
    price: $('price').value
      ? {
          amount: Number($('price').value),
          currency: $('currency').value,
          confirmed: $('price-confirmed').checked,
        }
      : null,
    photoNotes: photos.filter((p) => p.result).flatMap((p) => p.result.manifest.disclosure),
  };
}
function refresh() {
  if (!factMap.has('brand')) return;
  $('reviewed').checked = false;
  $('review').querySelector('summary b').textContent = '审核清单';
  let opt = $('assessment').querySelector('[value=none_seen]');
  opt.disabled =
    !$('inspected').checked || [...rows.defects.children].some((r) => r.getValue().confirmed);
  if (opt.disabled && $('assessment').value === 'none_seen') {
    $('assessment').value = 'unknown';
    $('defect-confirmed').checked = false;
  }
  $('draft-status').textContent = '';
  const input = values();
  $('grade-hint').textContent = ({
    sealed: '仅在原始封条完整、未拆未用且已核实时选择；不要用封条推断内部状态。',
    like_new: '检查外观几乎无使用痕迹；已知划痕或失败测试仍须披露。',
    used_good: '看得到正常轻微使用痕迹；另外检查并记录实际功能。',
    used_fair: '存在明显划痕、磨损或其他使用痕迹，保留实物特写。',
    faulty: '存在已知功能故障、损坏或缺件，逐项注明，不隐瞒。',
    unknown: '根据实物观察选择成色，未核实就保留未知。'
  })[input.condition.id];
  showGroups(input);
  try {
    draft = createDraft(input);
    $('review').hidden = false;
    $('input-error').textContent = '';
    const g = draft.facts;
    const confirmed = [
      g.brand,
      g.model,
      g.notes,
      g.price,
      ...g.accessories,
      ...g.defects,
      ...g.specs,
      ...g.functions.filter((t) => t.value || t.zh || t.en),
    ].filter((f) => f?.confirmed).length;
    const grade = g.condition.confirmed && g.condition.id !== 'unknown';
    const inspected = g.defectConfirmed && g.defectAssessment !== 'unknown';
    $('fact-count').textContent = '已确认 ' + (confirmed + Number(grade) + Number(inspected)) + ' 项';
    $('draft-error').hidden = true;
    $('draft-preview').hidden = false;
    display();
  } catch (e) {
    draft = null;
    $('review').hidden = true;
    $('pending').textContent = '!';
    $('fact-count').textContent = '需检查输入';
    const message =
      {
        'At least one confirmed defect is required': '请添加并确认至少一条具体瑕疵。',
        'Cannot say no defects observed without confirmed inspection and no confirmed defects':
          '请确认外观检查结果。',
        'Price must be a positive finite number': '请检查标价和可比记录，金额须大于 0 且不超过 10 亿。',
        'Use a valid YYYY-MM-DD date': '请选择有效的价格记录日期。',
        'Each observed market price needs a source label': '请填写每条可比价格的来源。',
      }[e.message] || e.message;
    $('draft-error').textContent = $('input-error').textContent = message;
    $('draft-error').hidden = false;
    $('draft-preview').hidden = true;
    $('review-list').replaceChildren();
    $('market-summary').replaceChildren();
  }
  for (const id of ['copy-title', 'copy-description', 'save-json', 'save-md', 'reviewed'])
    $(id).disabled = !draft;
}
function showGroups(g) {
  const status = (id, text, tone = '') => {
    const label = $(id).querySelector('summary span');
    label.textContent = text;
    label.className = tone;
  };
  const hasText = (fact) => [fact.value, fact.zh, fact.en].some((value) => value.trim());
  const count = (items) => items.filter((f) => f.confirmed && hasText(f)).length;
  const defects = count(g.defects);
  if (defects) status('defects', defects + ' 项瑕疵', 'danger');
  else if (g.defectAssessment === 'known') status('defects', '有瑕疵待确认', 'danger');
  else if (g.defects.length) status('defects', '瑕疵待核实', 'warning');
  else if (g.defectConfirmed && g.inspected && g.defectAssessment === 'none_seen')
    status('defects', '未见明显瑕疵', 'verified');
  else status('defects', '待检查', 'warning');
  const failed = g.functions.filter((t) => t.result === 'failed');
  if (failed.length)
    status(
      'functions',
      failed.length + ' 项未通过' + (count(failed) < failed.length ? ' · 待确认' : ''),
      'danger',
    );
  else if (!g.functions.length) status('functions', '未记录');
  else if (g.functions.some((t) => t.result === 'not_tested'))
    status('functions', '含未测试项', 'warning');
  else status('functions', count(g.functions) + ' / ' + g.functions.length + ' 已确认');
  for (const key of ['accessories', 'specs']) {
    const items = g[key];
    const complete =
      key === 'specs'
        ? items.filter((s) => s.confirmed && [s.name, s.value].every(hasText)).length
        : count(items);
    status(
      key,
      items.length ? complete + ' / ' + items.length + ' 已确认' : '未填写',
      complete < items.length ? 'warning' : '',
    );
  }
  status(
    'note-group',
    count([g.notes]) ? '已确认' : g.notes.value || g.notes.zh || g.notes.en ? '待确认' : '选填',
  );
  status(
    'pricing',
    g.price
      ? g.price.confirmed
        ? '已确认'
        : '标价待确认'
      : g.market.length
        ? g.market.length + ' 条记录'
        : '选填',
    g.price && !g.price.confirmed ? 'warning' : '',
  );
}

// Keep the exact draft text for selection, copy and export. Mark up only the template lines.
function previewDescription(description) {
  const headings = new Set([
    '已确认规格',
    'Confirmed specifications',
    '功能检查',
    'Function checks',
    '随附物品',
    'Included items',
    '已知问题 / 瑕疵',
    'Known issues / defects',
  ]);
  const content = document.createDocumentFragment();
  let issues = false;
  for (const line of description.split('\n')) {
    if (content.hasChildNodes()) content.append('\n');
    if (!line) issues = false;
    if (headings.has(line)) {
      issues = line === '已知问题 / 瑕疵' || line === 'Known issues / defects';
      content.append(el('strong', line));
    } else if (
      line.startsWith('• ') &&
      (issues || /: (卖家测试未通过|seller test failed)$/.test(line))
    ) {
      content.append(el('span', line, { class: 'issue' }));
    } else if (line.startsWith('• ') && /: (未测试|not tested)$/.test(line)) {
      content.append(el('span', line, { class: 'untested' }));
    } else content.append(line);
  }
  $('description').replaceChildren(content);
}

function display() {
  const l = draft.listing[lang];
  $('draft-preview').lang = lang;
  $('title').textContent = l.title;
  previewDescription(l.description);
  $('translation').textContent = l.translationNote || '';
  const { todo, omitted } = draft.review;
  $('pending').textContent = todo.length ? String(todo.length) + '待核' : '';
  $('pending').setAttribute('aria-label', `${todo.length} 项待核对，${omitted.length} 项未纳入`);
  $('pending').title = `${todo.length} 项待核对，${omitted.length} 项未纳入`;
  $('review-count').textContent =
    todo.length + omitted.length
      ? [todo.length && todo.length + ' 项待核对', omitted.length && omitted.length + ' 项未纳入']
          .filter(Boolean)
          .join(' · ')
      : '发布前核对';
  $('review-list').replaceChildren(
    ...reviewItems(draft.review).map(([id, text], i) => {
      const li = el('li');
      if (i < todo.length + omitted.length) {
        const link = el('a', text, { href: '#' + id });
        link.onclick = (event) => {
          event.preventDefault();
          const target = $(id);
          if (target instanceof HTMLDetailsElement) target.open = true;
          target.tabIndex = -1;
          target.focus({ preventScroll: true });
          target.scrollIntoView({ block: 'start' });
        };
        li.append(link);
      } else li.textContent = text;
      return li;
    }),
  );
  $('market-summary').replaceChildren(
    ...draft.market.map((m) =>
      el(
        'p',
        `${m.currency} · ${m.count} 条已确认可比记录 · ${m.low}–${m.high} · 中位数 ${m.median}（非估值）`,
      ),
    ),
  );
  $('zh').setAttribute('aria-pressed', lang === 'zh');
  $('en').setAttribute('aria-pressed', lang === 'en');
}
for (const [id, confirm] of [
  ['condition', 'condition-confirmed'],
  ['price', 'price-confirmed'],
  ['currency', 'price-confirmed'],
  ['assessment', 'defect-confirmed'],
])
  $(id).addEventListener('input', () => {
    $(confirm).checked = false;
  });
$('facts-form').addEventListener('input', refresh);
$('facts-form').addEventListener('submit', (e) => e.preventDefault());
for (let l of ['zh', 'en'])
  $(l).onclick = () => {
    lang = l;
    if (draft) display();
  };
function download(blob, name) {
  const url = URL.createObjectURL(blob),
    a = el('a', '', { href: url, download: name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
const json = (v, n) => download(new Blob([JSON.stringify(v, null, 2)], { type: 'application/json' }), n);
$('save-json').onclick = () => draft && json(draft, 'resale-draft.json');
$('save-md').onclick = () =>
  draft && download(new Blob([markdown(draft)], { type: 'text/markdown' }), 'resale-draft.md');
let statusTimer;
for (const [id, key] of [
  ['copy-title', 'title'],
  ['copy-description', 'description'],
])
  $(id).onclick = async () => {
    try {
      await navigator.clipboard.writeText(draft.listing[lang][key]);
      $('draft-status').textContent = '已复制 / Copied';
    } catch {
      $('draft-status').textContent = '无法访问剪贴板，请选择文字并复制。';
    }
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      $('draft-status').textContent = '';
    }, 3000);
  };
function clearPhotos() {
  epoch++;
  for (const p of photos) {
    URL.revokeObjectURL(p.url);
    if (p.output) URL.revokeObjectURL(p.output);
  }
  photos = [];
  active = -1;
  renderTray();
}
function load(data = {}) {
  document.querySelectorAll('.group, #review, #crop-options').forEach((d) => (d.open = false));
  $('file-error').textContent = '';
  makeIdentity(data);
  $('category').value = data.category || 'camera';
  $('condition').value = data.condition?.id || 'unknown';
  $('condition-confirmed').checked = !!data.condition?.confirmed;
  for (const k of Object.keys(rows)) {
    rows[k].replaceChildren();
    for (const r of data[k] || []) addRow(k, r);
  }
  $('inspected').checked = !!data.inspected;
  $('defect-confirmed').checked = !!data.defectConfirmed;
  $('assessment').value = data.defectAssessment || 'unknown';
  $('price').value = data.price?.amount ?? '';
  $('currency').value = data.price?.currency || 'CNY';
  $('price-confirmed').checked = !!data.price?.confirmed;
  refresh();
}
const initialMode = $('mode').textContent;
function setMode(isDemo) {
  $('mode').textContent = isDemo ? '虚构演示 · 非真实商品 / SYNTHETIC' : initialMode;
  $('mode').classList.toggle('synthetic', isDemo);
  document.querySelector('#draft .synthetic').hidden = !isDemo;
}
async function demo() {
  const generation = ++epoch;
  try {
    const [data, image] = await Promise.all([
      fetch('/demo-facts.json').then((r) => r.json()),
      fetch('/demo-camera.jpg').then((r) => r.blob()),
    ]);
    if (generation !== epoch) return;
    clearPhotos();
    load(data);
    setMode(true);
    await addPhotos([new File([image], 'SYNTHETIC-demo.jpg', { type: 'image/jpeg' })]);
  } catch (e) {
    $('file-error').textContent = '演示加载失败：' + e.message;
  }
}
$('demo').onclick = demo;
$('reset').onclick = () => {
  clearPhotos();
  setMode(false);
  load();
  $('photo-status').textContent = '';
};
async function addPhotos(list) {
  const token = epoch;
  $('file-error').textContent = '';
  const photoError = (message) => {
    $('file-error').textContent = message;
  };
  for (const file of list) {
    if (token !== epoch) return;
    if (photos.length >= 12) {
      photoError('最多 12 张照片。');
      break;
    }
    if (
      !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) ||
      !file.size ||
      file.size > 25 * 1024 * 1024
    ) {
      photoError('仅支持 25 MB 内有效 JPEG、PNG、WebP。');
      continue;
    }
    try {
      const bitmap = await createImageBitmap(file);
      if (bitmap.width * bitmap.height > 24e6) {
        bitmap.close();
        throw Error('图像超过 24 MP');
      }
      const dimensions = bitmap.width + ' × ' + bitmap.height;
      bitmap.close();
      if (token !== epoch) return;
      photos.push({ file, dimensions, url: URL.createObjectURL(file), result: null, output: null });
      active = photos.length - 1;
    } catch (e) {
      photoError('无法读取图片：' + e.message);
    }
  }
  if (token !== epoch) return;
  renderTray();
  if (active >= 0) showPhoto();
  refresh();
}
$('photo-file').onchange = (e) => {
  addPhotos([...e.target.files]);
  e.target.value = '';
};
const drop = $('drop');
drop.ondragover = (e) => {
  e.preventDefault();
  drop.classList.add('dragging');
};
drop.ondragleave = (e) => {
  if (!drop.contains(e.relatedTarget)) drop.classList.remove('dragging');
};
drop.ondrop = (e) => {
  e.preventDefault();
  drop.classList.remove('dragging');
  addPhotos([...e.dataTransfer.files]);
};
function renderTray() {
  $('tray').replaceChildren();
  photos.forEach((p, i) => {
    const b = el('button', '', {
      'aria-pressed': i === active ? 'true' : 'false',
      'aria-label': `照片 ${i + 1}: ${p.file.name}`,
    });
    b.append(el('img', '', { src: p.url, alt: '' }), document.createTextNode(String(i + 1)));
    b.onclick = () => {
      epoch++;
      active = i;
      renderTray();
      showPhoto();
    };
    $('tray').append(b);
  });
  $('photo-tools').hidden = $('gallery').hidden = active < 0;
  $('empty').hidden = active >= 0;
  $('more').hidden = photos.length >= 12;
  $('count').textContent = photos.length + ' / 12 张';
  $('photo-total').textContent = photos.length || '';
  $('tips').open = active < 0 && !matchMedia('(max-width: 740px)').matches;
  if (active < 0) {
    $('original').removeAttribute('src');
    $('prepared').removeAttribute('src');
  }
}
function showPhoto() {
  const p = photos[active];
  if (!p) return;
  $('photo-name').textContent = p.file.name;
  $('original').src = p.url;
  $('dimensions').textContent = p.dimensions;
  $('output').hidden = !p.output;
  if (p.output) $('prepared').src = p.output;
  else $('prepared').removeAttribute('src');
  $('rotate').value = p.result?.manifest.adjustments.rotate || 0;
  $('brightness').value = p.result?.manifest.adjustments.brightness || 1;
  $('bright-value').value = Number($('brightness').value).toFixed(2);
  $('format').value = p.result?.manifest.adjustments.format || 'jpeg';
  const crop = p.result?.manifest.adjustments.crop;
  $('crop').checked = !!crop;
  $('crop-confirmed').checked = !!crop;
  for (const k of ['left', 'top', 'width', 'height'])
    $(k).value = crop?.[k] ?? (k === 'left' || k === 'top' ? 0 : '');
  $('save-photo').disabled = $('save-manifest').disabled = !p.result;
  $('photo-status').textContent = p.result ? p.result.manifest.disclosure.join(' · ') : '副本尚未生成。';
}
function invalidate() {
  const p = photos[active];
  if (!p) return;
  epoch++;
  if (p.output) URL.revokeObjectURL(p.output);
  p.output = null;
  p.result = null;
  $('output').hidden = true;
  $('prepared').removeAttribute('src');
  $('save-photo').disabled = $('save-manifest').disabled = true;
  $('photo-status').textContent = '调整已改变，请重新生成副本。';
  refresh();
}
for (const id of [
  'rotate',
  'brightness',
  'format',
  'crop',
  'crop-confirmed',
  'left',
  'top',
  'width',
  'height',
])
  $(id).addEventListener('input', () => {
    $('bright-value').value = Number($('brightness').value).toFixed(2);
    invalidate();
  });
$('prepare').onclick = async () => {
  if (active < 0 || processing) return;
  let p = photos[active],
    token = ++epoch;
  processing = true;
  $('prepare').disabled = true;
  $('photo-status').textContent = '本机处理中…';
  try {
    let opts = {
      rotate: Number($('rotate').value),
      brightness: Number($('brightness').value),
      format: $('format').value,
    };
    if ($('crop').checked) {
      opts.crop = Object.fromEntries(
        ['left', 'top', 'width', 'height'].map((k) => [k, Number($(k).value)]),
      );
      opts.cropKeepsDefectsVisible = $('crop-confirmed').checked;
    }
    let result = await processBrowserPhoto(p.file, opts);
    if (token !== epoch || p !== photos[active]) return;
    if (p.output) URL.revokeObjectURL(p.output);
    p.result = result;
    p.output = URL.createObjectURL(result.blob);
    showPhoto();
    refresh();
  } catch (e) {
    if (token === epoch) $('photo-status').textContent = e.message;
  } finally {
    processing = false;
    $('prepare').disabled = false;
  }
};
$('save-original').onclick = () => {
  let p = photos[active];
  if (p) download(p.file, p.file.name);
};
$('save-photo').onclick = () => {
  let p = photos[active];
  if (p?.result)
    download(
      p.result.blob,
      'prepared-' + (active + 1) + '.' + (p.result.manifest.output.format === 'jpeg' ? 'jpg' : 'png'),
    );
};
$('save-manifest').onclick = () => {
  let p = photos[active];
  if (p?.result) json(p.result.manifest, 'photo-manifest-' + (active + 1) + '.json');
};
$('remove-photo').onclick = () => {
  epoch++;
  let p = photos.splice(active, 1)[0];
  URL.revokeObjectURL(p.url);
  if (p.output) URL.revokeObjectURL(p.output);
  active = photos.length ? Math.min(active, photos.length - 1) : -1;
  renderTray();
  showPhoto();
  refresh();
};
load();

$('reviewed').onchange = () => {
  $('review').querySelector('summary b').textContent = $('reviewed').checked ? '已自行核对' : '审核清单';
};

const viewer = $('viewer');
const enlarged = viewer.querySelector('img');
for (const id of ['original', 'prepared']) {
  $('open-' + id).onclick = () => {
    $('viewer-label').textContent = id === 'original' ? '原图' : '调整副本';
    enlarged.src = $(id).src;
    enlarged.classList.remove('actual');
    $('zoom').textContent = '原始尺寸';
    viewer.showModal();
    enlarged.parentElement.scrollTo(0, 0);
  };
}
viewer.onclose = () => enlarged.removeAttribute('src');
$('zoom').onclick = () => {
  const actual = enlarged.classList.toggle('actual');
  $('zoom').textContent = actual ? '适应窗口' : '原始尺寸';
};

const links = [...document.querySelectorAll('.steps a')];
// Keep mobile in-page navigation entirely local; hash navigation can reload favicon resources.
for (const link of links) {
  link.addEventListener('click', (event) => {
    event.preventDefault();
    const target = document.querySelector(link.hash);
    target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'start' });
  });
}

function updateStep() {
  if (!links[0].getClientRects().length) return;
  const bottom = Math.ceil(window.scrollY + innerHeight) >= document.documentElement.scrollHeight;
  const current = bottom
    ? links.at(-1)
    : links.findLast((link) => document.querySelector(link.hash).getBoundingClientRect().top <= 85) ||
      links[0];
  for (const link of links) {
    if (link === current) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}
window.addEventListener('scroll', updateStep, { passive: true });
const panelObserver = new ResizeObserver((entries) => {
  for (const entry of entries) {
    entry.target.style.setProperty('--height', entry.target.offsetHeight + 'px');
  }
  updateStep();
});
document.querySelectorAll('.panel').forEach((panel) => panelObserver.observe(panel));
