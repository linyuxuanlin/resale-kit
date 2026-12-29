import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDraft } from '../src/core.mjs';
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
