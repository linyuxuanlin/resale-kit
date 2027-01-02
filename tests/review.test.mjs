import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDraft, visibleRowNumbers } from '../src/core.mjs';
import { reviewItems } from '../src/review.mjs';

test('review links cover all draft checks, including unconfirmed and conflicting records', () => {
  const item = JSON.parse(readFileSync(new URL('../public/demo-facts.json', import.meta.url)));
  item.condition.id = 'like_new';
  item.functions[0].result = 'failed';
  item.defects.push({ value: 'unverified', confirmed: false });
  const { review } = createDraft(item);
  const before = structuredClone(review);
  const links = reviewItems(review);
  assert.deepEqual(review, before);
  assert.equal(links.length, review.todo.length + review.omitted.length + review.required.length);
  assert.ok(links.some(([id, text]) => id === 'grade' && text.includes('失败')));
  assert.ok(links.some(([id, text]) => id === 'grade' && text.includes('瑕疵')));
  assert.ok(links.some(([id, text]) => id === 'defects' && text.includes('瑕疵 2')));
  assert.ok(links.some(([id, text]) => id === 'specs' && text.includes('规格 2')));
  assert.ok(links.some(([id, text]) => id === 'pricing' && text.includes('标价')));
  const page = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const [id] of [...links, ...reviewItems(createDraft({ category: 'camera' }).review)]) {
    assert.ok(page.includes('id="' + id + '"'), id);
  }
});

test('future checks remain visible even when no localized label exists', () => {
  const links = reviewItems({
    todo: ['Check example'],
    omitted: ['example 5'],
    required: ['Example reminder'],
  });
  assert.deepEqual(
    links.map(([, text]) => text),
    ['Check example', '未纳入草稿：example 5', 'Example reminder'],
  );
});

test('English review preserves every target and leaves the bilingual export intact', () => {
  const item = JSON.parse(readFileSync(new URL('../public/demo-facts.json', import.meta.url)));
  item.condition.id = 'like_new';
  item.functions[0].result = 'failed';
  item.defects.push({ value: 'Possible scuff', confirmed: false });
  const { review } = createDraft(item);
  const before = structuredClone(review);
  const links = reviewItems(review, 'en');
  assert.deepEqual(
    links.map(([id]) => id),
    reviewItems(review).map(([id]) => id),
  );
  const page = readFileSync(new URL('../en/index.html', import.meta.url), 'utf8');
  for (const [id, label] of [
    ...links,
    ...reviewItems(createDraft({ category: 'camera' }).review, 'en'),
  ]) {
    assert.ok(page.includes('id="' + id + '"'), id);
    assert.doesNotMatch(label, /\p{Script=Han}/u);
  }
  assert.ok(links.some(([id, label]) => id === 'defects' && label.includes('defect 2')));
  assert.ok(links.some(([id, label]) => id === 'specs' && label.includes('spec 2')));
  assert.ok(links.some(([id, label]) => id === 'pricing' && label.includes('asking price')));
  assert.deepEqual(review, before);
});


test('live numbering preserves blank-row gaps while exports keep compact numbering', () => {
  const blank={value:'\u200b',confirmed:false};
  const fact={value:'Pending issue',confirmed:false};
  const input={category:'phone', specs:[{name:blank,value:blank},{name:fact,value:blank}],
    functions:[{...blank,result:'not_tested'},{...fact,result:'not_tested'}],
    accessories:[blank,fact], defects:[blank,{value:'Dent',confirmed:true},fact]};
  const {review,facts}=createDraft(input);
  assert.ok(review.todo.includes('Inspect and confirm possible defect 2 before publishing'));
  assert.deepEqual(facts.defects.map(x=>x.value),['Dent','Pending issue']);
  const map=visibleRowNumbers(input);
  for (const lang of ['en','zh']) {
    const links=reviewItems(review,lang,map);
    for (const id of ['specs','functions','accessories'])
      assert.ok(links.some(([target,label])=>target===id&&label.endsWith(' 2')));
    assert.equal(links.filter(([target,label])=>target==='defects'&&/3(?: before publishing)?$/.test(label)).length,2);
    assert.ok(!links.some(([target,label])=>target==='defects'&&/2(?: before publishing)?$/.test(label)));
  }
  assert.ok(reviewItems(review,'en').some(([id,label])=>id==='defects'&&label.includes('defect 2')));
});
