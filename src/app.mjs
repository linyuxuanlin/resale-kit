import {
  createDraft,
  markdown,
  CATEGORY,
  CONDITION,
  detectPhotoType,
  processBrowserPhoto,
} from './offline.mjs';
import { PHOTO_MAX_PIXELS } from './photo-policy.mjs';
import { currencies, validateAmount, hasVisibleText, hasFactText, visibleRowNumbers } from './core.mjs';
import { reviewItems } from './review.mjs';
import { english, t, conditionHint, errorMessage, photoSummary } from './workspace-text.mjs';
const locale = english ? 'en' : 'zh';
const defaultCurrency = t('CNY', 'USD');
const $ = (id) => document.getElementById(id);
const el = (tag, text = '', attrs = {}) => {
  const e = document.createElement(tag);
  e.textContent = text;
  Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
  return e;
};
const option = (id, t) => el('option', t, { value: id });
$('category').append(option('', t('请选择商品类别', 'Choose a category')));
Object.entries(CATEGORY).forEach(([id, v]) =>
  $('category').append(option(id, english ? v[1] : v.join(' / '))),
);
const conditionLabels = {
  unknown: 'Unconfirmed',
  sealed: 'Factory sealed',
  like_new: 'Like new',
  used_good: 'Used, light wear',
  used_fair: 'Used, noticeable wear',
  faulty: 'Faulty or incomplete',
};
Object.entries(CONDITION).forEach(([id, v]) =>
  $('condition').append(option(id, t(v[0], conditionLabels[id]))),
);
currencies.forEach((v) => $('currency').append(option(v, v)));
let draft = null,
  lang = locale,
  photos = [],
  active = -1,
  dirty = false,
  importSession = { pending: 0 };
const groups = {
  specs: t('规格', 'specification'),
  functions: t('测试', 'test'),
  accessories: t('物品', 'item'),
  defects: t('瑕疵', 'defect'),
};
const rows = {};
const factMap = new Map();
function updateAmount(field, currency, confirmation) {
  let error;
  if (field.value || field.validity.badInput) {
    try {
      validateAmount(field.valueAsNumber, currency.value, field.value);
    } catch (e) {
      error = e;
    }
  }
  confirmation.disabled = !field.value || !!error;
  if (confirmation.disabled) confirmation.checked = false;
  field.setAttribute('aria-invalid', String(!!error));
  field.amountError = error;
}
function field(label, value = '', type = 'text') {
  let l = el('label', label),
    i = el('input', '', { type, placeholder: t('未填写', 'Not entered') });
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
  d.append(el('summary', t('双语', 'Translations')));
  let [zl, z] = field(t('中文', 'Chinese'), data.zh),
    [enl, en] = field('English', data.en);
  if (english) d.append(enl, zl);
  else d.append(zl, enl);
  let [cl, c] = checked(t('已确认', 'Confirm'), data.confirmed);
  c.setAttribute('aria-label', t('已确认' + title, 'Confirm ' + title.toLowerCase()));
  d.querySelector('summary').setAttribute(
    'aria-label',
    t(title + '的中英文表述（可选）', 'Optional translations for ' + title.toLowerCase()),
  );
  box.append(l, cl, d);
  const hasText = () => [v, z, en].some((input) => hasVisibleText(input.value));
  c.disabled = !hasText();
  for (const input of [v, z, en])
    input.addEventListener('input', () => {
      // A translation belongs to this exact source, even when Details is closed.
      if (input === v) z.value = en.value = '';
      c.disabled = !hasText();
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
    ['brand', t('品牌', 'Brand')],
    ['model', t('型号', 'Model')],
  ]) {
    let f = makeFact(title, data[key] || {});
    factMap.set(key, f);
    $('identity').append(f.box);
  }
  $('notes').replaceChildren();
  let f = makeFact(t('补充说明', 'Seller notes'), data.notes || {});
  factMap.set('notes', f);
  $('notes').append(f.box);
}
function addRow(key, data = {}, focus = false) {
  let container = rows[key],
    box = el('div', '', { class: 'fact' }),
    header = el('div', '', { class: 'row-head' }),
    remove = el('button', t('移除', 'Remove'), { type: 'button' });
  header.append(el('b'), remove);
  box.append(header);
  let get;
  if (key === 'specs') {
    let a = makeFact(t('规格名称', 'Spec name'), data.name || {}),
      b = makeFact(t('规格数值', 'Spec value'), data.value || {});
    box.append(a.box, b.box);
    get = () => ({
      name: a.get(),
      value: b.get(),
      confirmed: a.get().confirmed && b.get().confirmed,
    });
  } else if (key === 'market') {
    let [l, a] = field(t('金额', 'Amount'), data.amount, 'number'),
      c = el('select');
    currencies.forEach((v) => c.append(option(v, v)));
    c.value = data.currency || defaultCurrency;
    let cl = el('label', t('货币', 'Currency'));
    cl.append(c);
    let [dl, d] = field(t('日期', 'Date'), data.date, 'date'),
      [sl, s] = field(t('来源', 'Source'), data.source),
      [kl, k] = checked(t('可比商品', 'Comparable item'), data.comparable),
      [vl, v] = checked(t('已确认记录', 'Confirm comparison'), data.confirmed);
    a.step = 'any';
    updateAmount(a, c, v);
    box.append(l, cl, dl, sl, kl, vl);
    for (const input of [a, c, d, s, k])
      input.addEventListener('input', () => {
        v.checked = false;
        updateAmount(a, c, v);
      });
    get = () =>
      !a.value &&
      !a.validity.badInput &&
      !d.value &&
      !d.validity.badInput &&
      !s.value.trim() &&
      !k.checked &&
      !v.checked
        ? null
        : {
            amount: Number(a.value),
            currency: c.value,
            date: d.value,
            source: s.value,
            confirmed: v.checked,
            comparable: k.checked,
          };
  } else {
    let f = makeFact(
      key === 'functions'
        ? t('测试项', 'Function')
        : key === 'defects'
          ? t('具体瑕疵', 'Defect')
          : t('物品名称', 'Item name'),
      data,
    );
    box.append(f.box);
    if (key === 'functions') {
      let s = el('select');
      [
        ['not_tested', t('未测试', 'Not tested')],
        ['passed', t('测试通过', 'Passed')],
        ['failed', t('测试未通过', 'Failed')],
      ].forEach(([v, t]) => s.append(option(v, t)));
      s.value = data.result || 'not_tested';
      s.addEventListener('input', () => {
        f.inputs[3].checked = false;
      });
      let l = el('label', t('测试结果', 'Result'));
      l.append(s);
      f.box.firstChild.after(l);
      get = () => ({ ...f.get(), result: s.value });
    } else get = f.get;
  }
  box.getValue = get;
  function numberRows() {
    [...container.children].forEach((row, i) => {
      const label =
        key === 'market'
          ? t('价格记录', 'Comparison')
          : t(groups[key], groups[key][0].toUpperCase() + groups[key].slice(1));
      const name = label + ' ' + (i + 1);
      row.querySelector('b').textContent = name;
      row.querySelector('button').setAttribute('aria-label', t('移除', 'Remove ') + name);
      row.setAttribute('role', 'group');
      row.setAttribute('aria-label', name);
    });
  }
  remove.onclick = () => {
    dirty = true;
    box.remove();
    numberRows();
    container.nextElementSibling.focus();
    refresh();
  };
  container.append(box);
  numberRows();
  if (focus) {
    dirty = true;
    refresh();
    box.querySelector('input')?.focus();
  }
}
for (const [k, name] of Object.entries(groups)) {
  const list = el('div');
  const add = el('button', english ? '+ Add ' + name : '＋ 添加' + name, {
    type: 'button',
    class: 'add',
  });
  rows[k] = list;
  add.onclick = () => addRow(k, {}, true);
  $(k).append(list, add);
}
rows.market = $('market');
document.querySelector('[data-add=market]').onclick = () => addRow('market', {}, true);
// The offline schema allows 50 notes. Twelve fully adjusted photos can exceed that.
function photoNotes() {
  const groups = photos.filter((p) => p.result).map((p) => p.result.manifest.disclosure);
  const notes = groups.flat();
  return notes.length <= 50 ? notes : groups.map((group) => group.join(' · '));
}
function values() {
  return {
    category: $('category').value,
    brand: factMap.get('brand').get(),
    model: factMap.get('model').get(),
    condition: { id: $('condition').value, confirmed: $('condition-confirmed').checked },
    notes: factMap.get('notes').get(),
    ...Object.fromEntries(
      Object.keys(rows).map((k) => [
        k,
        [...rows[k].children].map((r) => r.getValue()).filter(Boolean),
      ]),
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
    photoNotes: photoNotes(),
  };
}
function refresh() {
  if (!factMap.has('brand')) return;
  $('reviewed').checked = false;
  $('review').querySelector('summary b').textContent = t('审核清单', 'Review');
  $('condition-confirmed').disabled = $('condition').value === 'unknown';
  updateAmount($('price'), $('currency'), $('price-confirmed'));
  let opt = $('assessment').querySelector('[value=none_seen]');
  opt.disabled =
    !$('inspected').checked ||
    [...rows.defects.children].some((row) => {
      const { value, zh, en } = row.getValue();
      return [value, zh, en].some(hasVisibleText);
    });
  if (opt.disabled && $('assessment').value === 'none_seen') {
    $('assessment').value = 'unknown';
    $('defect-confirmed').checked = false;
  }
  $('defect-confirmed').disabled = $('assessment').value === 'unknown';
  $('draft-status').textContent = '';
  const input = values();
  $('draft-start').hidden = !!input.category;
  for (const l of ['zh', 'en']) $(l).setAttribute('aria-pressed', lang === l);
  $('grade-hint').textContent = conditionHint(input.condition.id);
  showGroups(input);
  try {
    for (const field of $('pricing').querySelectorAll('input[type=number]')) {
      if (field.amountError) throw field.amountError;
    }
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
    const total = 1 + confirmed + Number(grade) + Number(inspected);
    $('fact-count').textContent = t('已确认 ' + total + ' 项', total + ' confirmed');
    $('draft-error').hidden = true;
    $('draft-error').textContent = '';
    $('draft-preview').hidden = false;
    display();
  } catch (e) {
    draft = null;
    for (const id of ['title', 'description', 'translation', 'review-count'])
      $(id).textContent = '';
    const waiting = e.message === 'Select a supported category';
    $('review').hidden = true;
    $('pending').removeAttribute('aria-label');
    $('pending').removeAttribute('title');
    $('pending').textContent = waiting ? '' : '!';
    $('fact-count').textContent = waiting
      ? t('待选类别', 'Choose category')
      : t('需检查输入', 'Check inputs');
    const message = waiting ? '' : errorMessage(e);
    // Keep the correction near the affected group, even if the seller collapses it.
    const group = /defect|inspection/.test(e.message)
      ? 'defects'
      : /[Pp]rice|date|market/.test(e.message)
        ? 'pricing'
        : /Function test/.test(e.message)
          ? 'functions'
          : null;
    if (group) $(group).after($('input-error'));
    else $('facts-form').append($('input-error'));
    $('draft-error').textContent = $('input-error').textContent = message;
    $('draft-error').hidden = waiting;
    $('draft-preview').hidden = true;
    $('review-list').replaceChildren();
    $('market-summary').replaceChildren();
  }
  for (const id of [
    'copy-title',
    'copy-description',
    'save-json',
    'save-md',
    'reviewed',
    'en',
    'zh',
  ])
    $(id).disabled = !draft;
}
function showGroups(g) {
  const status = (id, text, tone = '') => {
    const label = $(id).querySelector('summary span');
    label.textContent = text;
    label.className = tone;
  };
  const hasText = hasFactText;
  const count = (items) => items.filter((f) => f.confirmed && hasText(f)).length;
  const defects = count(g.defects);
  if (defects) status('defects', english ? defects + ' confirmed' : defects + ' 项瑕疵', 'danger');
  else if (g.defectAssessment === 'known')
    status('defects', t('有瑕疵待确认', 'Add details'), 'danger');
  else if (g.defects.some(hasText)) status('defects', t('瑕疵待核实', 'Check details'), 'warning');
  else if (g.defectConfirmed && g.inspected && g.defectAssessment === 'none_seen')
    status('defects', t('未见明显瑕疵', 'None seen'), 'verified');
  else status('defects', t('待检查', 'Inspect'), 'warning');
  const failed = g.functions.filter((t) => t.result === 'failed');
  if (failed.length)
    status(
      'functions',
      failed.length +
        t(' 项未通过', ' failed') +
        (count(failed) < failed.length ? t(' · 待确认', ' · Check') : ''),
      'danger',
    );
  else if (!g.functions.length) status('functions', t('未记录', 'No tests'));
  else if (g.functions.some((t) => t.result === 'not_tested'))
    status('functions', t('含未测试项', 'Untested'), 'warning');
  else
    status(
      'functions',
      count(g.functions) + ' / ' + g.functions.length + t(' 已确认', ' confirmed'),
    );
  for (const key of ['accessories', 'specs']) {
    const items = g[key];
    const complete =
      key === 'specs'
        ? items.filter((s) => s.confirmed && [s.name, s.value].every(hasText)).length
        : count(items);
    status(
      key,
      items.length
        ? complete + ' / ' + items.length + t(' 已确认', ' confirmed')
        : t('未填写', 'Not entered'),
      complete < items.length ? 'warning' : '',
    );
  }
  status(
    'note-group',
    count([g.notes])
      ? t('已确认', 'Confirmed')
      : g.notes.value || g.notes.zh || g.notes.en
        ? t('待确认', 'Check')
        : t('选填', 'Optional'),
  );
  status(
    'pricing',
    g.price
      ? g.price.confirmed
        ? t('已确认', 'Confirmed')
        : t('标价待确认', 'Check price')
      : g.market.length
        ? g.market.length + t(' 条记录', ' recorded')
        : t('选填', 'Optional'),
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
  for (const id of ['title', 'description', 'translation']) $(id).lang = lang;
  $('title').textContent = l.title;
  previewDescription(l.description);
  $('translation').textContent = l.translationNote || '';
  const { todo, omitted } = draft.review;
  $('pending').textContent = todo.length ? String(todo.length) + t('待核', '') : '';

  $('pending').title = english
    ? `${todo.length} to check, ${omitted.length} omitted`
    : `${todo.length} 项待核对，${omitted.length} 项未纳入`;
  $('pending').setAttribute('aria-label', $('pending').title);
  $('review-count').textContent =
    todo.length + omitted.length
      ? [
          todo.length && todo.length + t(' 项待核对', ' to check'),
          omitted.length && omitted.length + t(' 项未纳入', ' omitted'),
        ]
          .filter(Boolean)
          .join(' · ')
      : t('发布前核对', 'Final checks');
  $('review-list').replaceChildren(
    ...reviewItems(draft.review, locale, visibleRowNumbers(values())).map(([id, text], i) => {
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
        english
          ? `${m.currency} · ${m.count} comparable · Low ${m.low} · Median ${m.median} · High ${m.high}. Seller observations only. No valuation.`
          : `${m.currency} · ${m.count} 条已确认可比记录 · ${m.low}–${m.high} · 中位数 ${m.median}（非估值）`,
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
  ['inspected', 'defect-confirmed'],
])
  $(id).addEventListener('input', () => {
    $(confirm).checked = false;
  });
$('facts-form').addEventListener('input', () => {
  dirty = true;
  refresh();
});
$('choose-category').onclick = () => $('category').focus();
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
const json = (v, n) =>
  download(new Blob([JSON.stringify(v, null, 2)], { type: 'application/json' }), n);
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
      $('draft-status').textContent = t('已复制 / Copied', 'Copied');
    } catch {
      $('draft-status').textContent = t(
        '无法访问剪贴板，请选择文字并复制。',
        'Clipboard unavailable. Select the text and copy it manually.',
      );
    }
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => {
      $('draft-status').textContent = '';
    }, 3000);
  };
function clearPhotos() {
  const cancelled = importSession.pending > 0;
  importSession = { pending: 0 };
  $('import-status').textContent = cancelled
    ? t('已取消照片导入。', 'Photo import cancelled.')
    : '';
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
  lang = locale;
  dirty = !!data.demo;
  makeIdentity(data);
  $('category').value = data.category || '';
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
  $('currency').value = data.price?.currency || defaultCurrency;
  $('price-confirmed').checked = !!data.price?.confirmed;
  refresh();
}
const initialMode = $('mode').textContent;
function setMode(isDemo) {
  $('mode').textContent = isDemo
    ? t(
        '虚构演示 · 非真实商品 / SYNTHETIC',
        'SYNTHETIC demo · Fictional item. Clear before entering your own facts.',
      )
    : initialMode;
  $('mode').classList.toggle('synthetic', isDemo);
  document.querySelector('#draft .synthetic').hidden = !isDemo;
}
async function demo() {
  if (!allowReplacement(t('载入演示将替换当前内容。', 'Load the demo and replace this workspace?')))
    return;
  clearPhotos();
  load(__DEMO_FACTS__);
  setMode(true);
  const bytes = Uint8Array.from(atob(__DEMO_JPEG__), (c) => c.charCodeAt(0));
  await addPhotos([new File([bytes], 'SYNTHETIC-demo.jpg', { type: 'image/jpeg' })]);
}
function allowReplacement(action) {
  if (!dirty && !photos.length && !importSession.pending) return true;
  return window.confirm(
    action +
      '\n\n' +
      t(
        '当前填写的信息、照片和调整将丢失，正在导入的照片也会被取消。原文件不受影响。确定继续吗？',
        'You will lose these facts, photos and edits. Pending imports will stop. Original files stay on your device.',
      ),
  );
}
for (const link of document.querySelectorAll('.mast a[hreflang], .mast .brand')) {
  link.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    if (
      !allowReplacement(
        t(
          '离开并打开新工作台？切换草稿语言可保留当前内容。',
          'Leave for a new workspace? Use the draft preview tabs to switch languages and keep your work.',
        ),
      )
    ) {
      event.preventDefault();
    }
  });
}
$('demo').onclick = demo;
$('reset').onclick = () => {
  if (!allowReplacement(t('清空工作台？', 'Clear this workspace?'))) return;
  clearPhotos();
  setMode(false);
  load();
  $('photo-status').textContent = '';
};
async function addPhotos(list) {
  if (!list.length) return;
  const session = importSession;
  if (!session.pending) $('file-error').textContent = '';
  session.pending++;
  $('import-status').textContent = t('正在本机读取照片…', 'Reading photos on this device…');
  try {
    await importPhotos(list, session);
  } finally {
    session.pending--;
    if (session === importSession && !session.pending) $('import-status').textContent = '';
  }
}
async function importPhotos(list, session) {
  const selected = photos[active];
  const revision = selected?.revision;
  const pending = [];
  const full = t(
    '最多 12 张照片。',
    'You can add up to 12 photos. Remove one before adding another.',
  );
  const photoError = (message) => {
    if (session === importSession) $('file-error').textContent = message;
  };
  for (const file of list) {
    if (session !== importSession) return;
    if (photos.length + pending.length >= 12) {
      photoError(full);
      break;
    }
    try {
      await detectPhotoType(file);
      if (session !== importSession) return;
      const bitmap = await createImageBitmap(file);
      if (bitmap.width * bitmap.height > PHOTO_MAX_PIXELS) {
        bitmap.close();
        photoError(t('图像超过 24 MP。', 'Choose an image of 24 megapixels or less.'));
        continue;
      }
      const { width, height } = bitmap;
      bitmap.close();
      if (session !== importSession) return;
      pending.push({ file, width, height });
    } catch (e) {
      photoError(
        e.message.startsWith('Invalid photo')
          ? errorMessage(e)
          : t(
              '无法读取图片，请检查文件是否损坏。',
              'Cannot read this image. Check that the file is intact.',
            ),
      );
    }
  }
  if (session !== importSession || !pending.length) return;
  for (const item of pending) {
    if (photos.length >= 12) {
      photoError(full);
      break;
    }
    photos.push({
      ...item,
      url: URL.createObjectURL(item.file),
      revision: 0,
      result: null,
      output: null,
    });
  }
  // Keep the controls attached to a photo the seller started editing during decode.
  const selectNew =
    active < 0 ||
    (photos[active] === selected && selected.revision === revision && !selected.processing);
  if (selectNew) active = photos.length - 1;
  renderTray();
  if (selectNew) showPhoto();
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
      'aria-label': t('照片 ', 'Photo ') + (i + 1) + ': ' + p.file.name,
    });
    const number = String(i + 1);
    b.append(
      el('img', '', { src: p.url, alt: '' }),
      english ? el('span', number) : document.createTextNode(number),
    );
    b.onclick = () => {
      active = i;
      renderTray();
      showPhoto();
      $('tray').children[i].focus({ preventScroll: true });
    };
    $('tray').append(b);
  });
  $('photo-tools').hidden = $('gallery').hidden = active < 0;
  $('empty').hidden = active >= 0;
  $('more').hidden = $('photo-file').disabled = photos.length >= 12;
  updateShots();
  $('count').textContent = photos.length + t(' / 12 张', ' / 12');
  $('photo-total').textContent = photos.length || '';
  if (!english) $('tips').open = active < 0 && !matchMedia('(max-width: 740px)').matches;
  if (active < 0) {
    $('photo-name').textContent = '';
    $('dimensions').textContent = $('photo-status').textContent = '';
    $('save-photo').disabled = $('save-manifest').disabled = true;
    $('original').removeAttribute('src');
    $('prepared').removeAttribute('src');
  }
}
function updateShots() {
  for (const badge of document.querySelectorAll('[data-shot]')) {
    const matches = photos.flatMap((p, i) => (p.shot === badge.dataset.shot ? [i + 1] : []));
    badge.textContent = matches.length
      ? (matches.length === 1 ? 'Photo ' : 'Photos ') + matches.join(', ')
      : '';
  }
}
$('shot')?.addEventListener('change', (event) => {
  photos[active].shot = event.target.value;
  updateShots();
  $('tips').open = true;
  refresh();
});
function showPhoto() {
  const p = photos[active];
  if (!p) return;
  if ($('shot')) $('shot').value = p.shot || '';
  $('photo-name').textContent = p.file.name;
  $('original').src = p.url;
  $('dimensions').textContent = p.width + ' × ' + p.height;
  $('output').hidden = !p.output;
  if (p.output) $('prepared').src = p.output;
  else $('prepared').removeAttribute('src');
  $('rotate').value = 0;
  $('brightness').value = 1;
  $('format').value = 'jpeg';
  $('crop').checked = $('crop-confirmed').checked = false;
  $('left').value = $('top').value = 0;
  $('width').value = $('height').value = '';
  for (const [id, value] of Object.entries(p.settings || {})) {
    if ($(id).type === 'checkbox') $(id).checked = value;
    else $(id).value = value;
  }
  $('bright-value').value = Number($('brightness').value).toFixed(2);
  showCropSize();
  $('prepare').disabled = !!p.processing;
  $('save-photo').disabled = $('save-manifest').disabled = !p.result;
  $('photo-status').classList.toggle('error', !!p.error);
  $('photo-status').textContent =
    p.error ||
    (p.processing
      ? t('本机处理中…', 'Preparing on this device…')
      : p.result
        ? photoSummary(p.result.manifest)
        : t('副本尚未生成。', 'Original only. Prepare a copy to compare and save it.'));
}
const cropFields = ['left', 'top', 'width', 'height'];
function showCropSize() {
  const hint = $('crop-size');
  const photo = photos[active];
  if (!hint || !photo) return;
  const rotated = Number($('rotate').value) % 180;
  const w = rotated ? photo.height : photo.width;
  const h = rotated ? photo.width : photo.height;
  const [left, top, width, height] = cropFields.map((id) => $(id).valueAsNumber);
  const inside =
    [left, top, width, height].every(Number.isInteger) &&
    left >= 0 &&
    top >= 0 &&
    width > 0 &&
    height > 0 &&
    left + width <= w &&
    top + height <= h;
  const retained = Math.floor((width * height * 100) / (w * h));
  const size = w + ' × ' + h + t(' 像素（旋转后）', ' px after rotation');
  hint.textContent =
    $('crop').checked && inside
      ? size + ' · ' + t('保留 ' + retained + '%', retained + '% retained')
      : size;
  for (const id of [...cropFields, 'crop-confirmed']) $(id).disabled = !$('crop').checked;
}
function invalidate() {
  const p = photos[active];
  if (!p) return;
  p.revision++;
  p.error = '';
  p.processing = false;
  $('prepare').disabled = false;
  if (p.output) URL.revokeObjectURL(p.output);
  showCropSize();
  p.settings = Object.fromEntries(
    settings.map((id) => [id, $(id).type === 'checkbox' ? $(id).checked : $(id).value]),
  );
  p.output = null;
  p.result = null;
  $('output').hidden = true;
  $('prepared').removeAttribute('src');
  $('save-photo').disabled = $('save-manifest').disabled = true;
  $('photo-status').classList.remove('error');
  $('photo-status').textContent = t(
    '调整已改变，请重新生成副本。',
    'Settings changed. Prepare a new copy.',
  );
  refresh();
}
const settings = ['rotate', 'brightness', 'format', 'crop', 'crop-confirmed', ...cropFields];
for (const id of settings)
  $(id).addEventListener('input', () => {
    $('bright-value').value = Number($('brightness').value).toFixed(2);
    if (['crop', ...cropFields, 'rotate'].includes(id)) $('crop-confirmed').checked = false;
    invalidate();
  });
$('prepare').onclick = async () => {
  const p = photos[active];
  if (!p || p.processing) return;
  const revision = p.revision;
  p.processing = true;
  p.error = '';
  $('prepare').disabled = true;
  $('photo-status').classList.remove('error');
  $('photo-status').textContent = t('本机处理中…', 'Preparing on this device…');
  try {
    if (!globalThis.crypto?.subtle) throw Error('Secure context required');
    let opts = {
      rotate: Number($('rotate').value),
      brightness: Number($('brightness').value),
      format: $('format').value,
    };
    if ($('crop').checked) {
      opts.crop = Object.fromEntries(cropFields.map((k) => [k, $(k).valueAsNumber]));
      opts.cropKeepsDefectsVisible = $('crop-confirmed').checked;
    }
    let result = await processBrowserPhoto(p.file, opts);
    if (revision !== p.revision || !photos.includes(p)) return;
    if (p.output) URL.revokeObjectURL(p.output);
    p.result = result;
    p.output = URL.createObjectURL(result.blob);
    refresh();
  } catch (e) {
    if (revision !== p.revision || !photos.includes(p)) return;
    p.error =
      e.message === 'Secure context required'
        ? t(
            '请使用 HTTPS 或本机地址生成可校验的副本。',
            'Open over HTTPS or localhost to create a copy with file hashes.',
          )
        : errorMessage(e, true);
  } finally {
    if (revision === p.revision) {
      p.processing = false;
      if (p === photos[active]) showPhoto();
    }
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
      (p.result.manifest.synthetic ? 'SYNTHETIC-prepared-' : 'prepared-') +
        (active + 1) +
        '.' +
        (p.result.manifest.output.format === 'jpeg' ? 'jpg' : 'png'),
    );
};
$('save-manifest').onclick = () => {
  let p = photos[active];
  if (p?.result)
    json(
      p.result.manifest,
      (p.result.manifest.synthetic ? 'SYNTHETIC-' : '') +
        'photo-manifest-' +
        (active + 1) +
        '.json',
    );
};
$('remove-photo').onclick = () => {
  $('file-error').textContent = '';
  let p = photos.splice(active, 1)[0];
  URL.revokeObjectURL(p.url);
  if (p.output) URL.revokeObjectURL(p.output);
  active = photos.length ? Math.min(active, photos.length - 1) : -1;
  renderTray();
  showPhoto();
  refresh();
};
renderTray();
load();

$('reviewed').onchange = () => {
  $('review').querySelector('summary b').textContent = $('reviewed').checked
    ? t('已自行核对', 'Reviewed')
    : t('审核清单', 'Review');
};

const viewer = $('viewer');
const enlarged = viewer.querySelector('img');
for (const id of ['original', 'prepared']) {
  $('open-' + id).onclick = () => {
    $('viewer-label').textContent =
      id === 'original' ? t('原图', 'Original') : t('调整副本', 'Copy');
    enlarged.src = $(id).src;
    enlarged.classList.remove('actual');
    $('zoom').textContent = t('原始尺寸', 'Actual size');
    viewer.showModal();
    enlarged.parentElement.scrollTo(0, 0);
  };
}
viewer.onclose = () => enlarged.removeAttribute('src');
$('zoom').onclick = () => {
  const actual = enlarged.classList.toggle('actual');
  $('zoom').textContent = actual ? t('适应窗口', 'Fit to window') : t('原始尺寸', 'Actual size');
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
    updateStep();
  });
}

function updateStep() {
  if (!links[0].getClientRects().length) return;
  const bottom = Math.ceil(window.scrollY + innerHeight) >= document.documentElement.scrollHeight;
  let current = bottom
    ? links.at(-1)
    : links.findLast(
        (link) => document.querySelector(link.hash).getBoundingClientRect().top <= 85,
      ) || links[0];
  // On tablets both upper panels start on the same line. Follow keyboard focus there.
  if (
    current === links[1] &&
    $('photos').offsetTop === $('facts').offsetTop &&
    !$('facts').contains(document.activeElement)
  )
    current = links[0];
  for (const link of links) {
    if (link === current) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  }
}
document.addEventListener('focusin', updateStep);
window.addEventListener('scroll', updateStep, { passive: true });
const panelObserver = new ResizeObserver((entries) => {
  for (const entry of entries) {
    entry.target.style.setProperty('--height', entry.target.offsetHeight + 'px');
  }
  updateStep();
});
document.querySelectorAll('.panel').forEach((panel) => panelObserver.observe(panel));

for (const item of document.querySelectorAll('.intro .actions, .steps, .workspace'))
  item.hidden = false;
updateStep();
