import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const cli = join(root, 'bin/resale-kit.mjs');
const photo = join(root, 'public/demo-camera.jpg');
const facts = JSON.parse(readFileSync(join(root, 'public/demo-facts.json')));
const descriptor = JSON.parse(readFileSync(join(root, 'public/ai-tool.json')));
const noAddons = ['--no-addons'];

function workspace(t) {
  const dir = mkdtempSync(join(root, '.resale kit '));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function run(cwd, args, input, status = 0) {
  const child = spawnSync(process.execPath, args, { cwd, input, encoding: 'utf8', timeout: 10000 });
  assert.ifError(child.error);
  assert.equal(child.status, status, child.stderr);
  if (status === 0) assert.equal(child.stderr, '');
  return child;
}

const draft = { method: 'tools/call', params: { name: 'create_listing_draft', arguments: { facts } } };
const prepare = output => ({
  method: 'tools/call', params: { name: 'prepare_listing_photo', arguments: { input: photo, output } },
});

function mcp(cwd, flags, requests) {
  const server = descriptor.interfaces.mcp;
  assert.equal(server.transport, 'stdio');
  assert.equal(server.command, 'node');
  assert.deepEqual(server.args, ['/absolute/path/to/resale-kit/bin/mcp.mjs']);
  const entry = server.args[0].replace('/absolute/path/to/resale-kit', () => root);
  const lines = requests.map((r, i) => JSON.stringify({ jsonrpc: '2.0', id: i + 1, ...r }));
  const { stdout } = run(cwd, [...flags, entry], lines.join('\n') + '\n');
  const replies = stdout.trimEnd().split('\n').map(JSON.parse);
  assert.equal(replies.length, requests.length);
  return replies.map((reply, i) => {
    assert.equal(reply.jsonrpc, '2.0');
    assert.equal(reply.id, i + 1);
    assert.equal(reply.error, undefined);
    return reply.result;
  });
}

function checkDraft(result) {
  assert.equal(result.status, 'draft_requires_user_review');
  assert.match(result.listing.zh.title, /虚构示例/);
  assert.match(result.listing.en.description, /Synthetic demonstration only/);
  assert.match(result.listing.en.description, /Illustrated scratch/);
  assert.doesNotMatch(result.listing.en.description, /Sensor resolution|Seller asking price/);
}

test('CLI drafts the public demo with native addons disabled', () => {
  const args = [...noAddons, 'bin/resale-kit.mjs', 'draft', 'public/demo-facts.json'];
  checkDraft(JSON.parse(run(root, args).stdout));
  assert.match(run(root, [...args, '--format', 'md']).stdout, /^# 商品草稿 \/ Listing draft\n/);
});

test('public MCP launch identifies Resale Kit from a competing cwd and survives photo refusal', t => {
  const dir = workspace(t);
  mkdirSync(join(dir, 'bin'));
  writeFileSync(join(dir, 'bin/mcp.mjs'), "throw Error('Wrong server')");
  const [init, list, first, refused, next] = mcp(dir, noAddons, [
    { method: 'initialize' }, { method: 'tools/list' }, draft, prepare(join(dir, 'prepared.png')), draft,
  ]);
  assert.equal(descriptor.name, 'resale-kit');
  assert.match(descriptor.installation, /npm ci/);
  assert.deepEqual(init.serverInfo, { name: descriptor.name, version: descriptor.version });
  assert.deepEqual(list.tools.map(tool => tool.name), ['create_listing_draft', 'prepare_listing_photo']);
  assert.deepEqual(descriptor.interfaces.mcp.tools, list.tools.map(tool => tool.name));
  assert.ok(!first.isError && !next.isError);
  checkDraft(JSON.parse(first.content[0].text));
  assert.equal(refused.isError, true);
  assert.match(refused.content[0].text, /^Photo processing unavailable.*sharp/i);
  assert.doesNotMatch(JSON.stringify(refused), /[\\/]/);
  checkDraft(JSON.parse(next.content[0].text));
  assert.deepEqual(readdirSync(dir), ['bin']);
});

test('CLI photo refusal exposes no paths and leaves no image or manifest', t => {
  const dir = workspace(t);
  const { stdout, stderr } = run(dir, [
    ...noAddons, cli, 'photo', photo, 'prepared.jpg', '--manifest', 'edits.json',
  ], undefined, 1);
  assert.equal(stdout, '');
  assert.match(stderr, /^Resale Kit: Photo processing unavailable.*sharp/i);
  assert.doesNotMatch(stderr, /[\\/]/);
  assert.deepEqual(readdirSync(dir), []);
});

test('native CLI and MCP produce real photo exports with matching manifests', t => {
  const dir = workspace(t);
  const hash = file => createHash('sha256').update(readFileSync(file)).digest('hex');
  const before = hash(photo);
  const jpeg = join(dir, 'prepared.jpg'), png = join(dir, 'prepared.png');
  run(dir, [cli, 'photo', photo, jpeg, '--manifest', 'edits.json']);
  const [result] = mcp(dir, [], [prepare(png)]);
  assert.ok(!result.isError);
  for (const [output, manifest] of [
    [jpeg, JSON.parse(readFileSync(join(dir, 'edits.json')))],
    [png, JSON.parse(result.content[0].text)],
  ]) {
    assert.equal(manifest.originalSha256, before);
    assert.equal(manifest.outputSha256, hash(output));
    assert.equal(manifest.output.format, output === jpeg ? 'jpeg' : 'png');
    assert.ok(manifest.output.bytes > 0);
  }
  assert.equal(hash(photo), before);
});
