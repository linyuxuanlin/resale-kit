// Presentation only. The draft and its exported review messages stay untouched.
const prompts = new Map([
  ['brand not confirmed', ['identity', '核对品牌']],
  ['model not confirmed', ['identity', '核对型号']],
  ['Confirm physical condition', ['grade', '确认成色']],
  ['Inspect visible defects and confirm', ['defects', '检查外观并确认瑕疵']],
  [
    'Perform and record relevant function tests, or state they were not tested',
    ['functions', '核对功能测试，注明未测试的项目'],
  ],
  ['Confirm what is included; no accessories assumed', ['accessories', '确认实际随附的物品']],
  [
    'Reconcile high condition grade with confirmed defects; keep defects disclosed',
    ['grade', '成色与已知瑕疵可能冲突，请核对并保留瑕疵说明'],
  ],
  [
    'Reconcile condition grade with failed function tests; keep failures disclosed',
    ['grade', '成色与失败测试可能冲突，请核对并保留失败记录'],
  ],
  [
    'Verify the exact product in the original photographs; add close-ups of defects and accessories.',
    ['photos', '对照原图核对商品，补拍瑕疵和配件特写。'],
  ],
  [
    'Verify facts, asking price, and actual condition before using this draft.',
    ['facts', '使用草稿前核对商品信息、标价和实际成色。'],
  ],
  [
    'Do not hide or retouch defects. Keep original photo files.',
    ['photos', '保留原图，确保瑕疵清晰可见，未经修饰。'],
  ],
]);
const fields = new Map([
  ['brand', ['identity', '品牌']],
  ['model', ['identity', '型号']],
  ['notes', ['note-group', '补充说明']],
  ['asking price', ['pricing', '标价']],
  ['spec', ['specs', '规格']],
  ['accessory', ['accessories', '随附物品']],
  ['function test', ['functions', '功能测试']],
  ['unconfirmed defect', ['defects', '待确认瑕疵']],
]);
export function reviewItems({ todo, omitted, required }, locale = 'zh', rowNumbers = {}) {
  // Exports refer to compacted facts. Live UI instead refers to original visible rows.
  const visibleNumber = (group, index) => String(rowNumbers[group]?.[Number(index) - 1] ?? index);

  const prompt = (message) => {
    const defect = /^Inspect and confirm possible defect (\d+) before publishing$/.exec(message);
    if (defect) message = 'Inspect and confirm possible defect ' + visibleNumber('defects', defect[1]) + ' before publishing';
    if (locale === 'en') {
      const target = defect ? 'defects' : (prompts.get(message)?.[0] ?? 'facts');
      const label = {
        'brand not confirmed': 'Confirm the brand',
        'model not confirmed': 'Confirm the model',
        'Confirm what is included; no accessories assumed': 'Check which items are included',
        'Reconcile high condition grade with confirmed defects; keep defects disclosed':
          'Check the condition against disclosed defects. Keep the defects listed.',
        'Reconcile condition grade with failed function tests; keep failures disclosed':
          'Check the condition against failed tests. Keep the failures listed.',
      }[message];
      return [target, label ?? message];
    }
    if (defect) return ['defects', '核实可能存在的瑕疵 ' + visibleNumber('defects', defect[1])];
    return prompts.get(message) ?? ['facts', message];
  };
  const omission = (key) => {
    const name = key.replace(/ \d+$/, '');
    const [target, label] = fields.get(name) ?? ['facts', name];
    const index = / (\d+)$/.exec(key);
    if (index) key = name + ' ' + visibleNumber(target, index[1]);
    if (locale === 'en') return [target, 'Omitted from listing: ' + key];
    return [target, '未纳入草稿：' + label + key.slice(name.length)];
  };
  return [...todo.map(prompt), ...omitted.map(omission), ...required.map(prompt)];
}
