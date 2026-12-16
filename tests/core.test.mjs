import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  normalizedName, rootHex, hashFiles, CHUNK, MAX_FILES, MAX_JSON,
  leaf, pair, build, trace, parseDocument, inspect, inspectRoot
} from '../src/merkle.js';

const sha = s => '0x' + createHash('sha256').update(s).digest('hex');
const rec = (name, body) => ({ name, size: Buffer.byteLength(body), sha256: sha(body) });
const files = n => Array.from({ length:n }, (_,i) => rec('item-' + i + '.txt', 'sample:' + i));
const read = doc => parseDocument(JSON.stringify(doc));
const input = files(5);
const tree = build(input);
const single = tree.proofFor(input[1].name);
const anchor = tree.root;

test('empty bytes and non-ASCII data match Node SHA-256', async () => {
  const sources = ['', '☄️', 'a\0b'];
  assert.deepEqual(await hashFiles(sources.map((s,i) => new File([s], 'f'+i))),
    sources.map((s,i) => rec('f'+i,s)));
});

test('streaming a file over two chunk boundaries is exact', async () => {
  const data = new Uint8Array(CHUNK * 2 + 107).fill(222);
  const updates = [];
  const [file] = await hashFiles([new File([data], 'sample')], event => updates.push(event.done));
  assert.equal(file.sha256, sha(data));
  assert.deepEqual(updates, [CHUNK, CHUNK*2, data.length]);
});

test('cancellation cannot produce a partial file record', async () => {
  const controller = new AbortController();
  const pending = hashFiles([new File([new Uint8Array(CHUNK + 3)],'cancel')],
    () => controller.abort(), controller.signal);
  await assert.rejects(pending, { name:'AbortError' });
});

test('a short read cannot be mistaken for file contents', async () => {
  await assert.rejects(hashFiles([{ name:'short', size:19, slice:() => new Blob(['abc']) }]), /changed/);
});

test('NFC canonicalization, case sensitivity and invalid paths', async () => {
  assert.equal(normalizedName('e\u0301.txt'), 'é.txt');
  assert.deepEqual(await hashFiles([new File(['y'], 'e\u0301')]), [rec('é','y')]);
  for (const value of ['',' ','.','..','a/b','a\\b','a\0b','x\u202ey','\ud801','ю'.repeat(128)])
    assert.throws(() => normalizedName(value));
  assert.doesNotThrow(() => build([rec('A',''),rec('a','')]));
  assert.throws(() => build([rec('é',''),rec('e\u0301','')]), /Duplicate/);
});

test('empty, oversized or duplicate collections are rejected before hashing', async () => {
  assert.throws(() => build([]));
  assert.throws(() => build(files(MAX_FILES + 1)));
  await assert.rejects(hashFiles([new File([], 'x'),new File([], 'x')]), /Duplicate/);
});

test('the root binds file name, size and content independently', () => {
  const record = input[0];
  for (const delta of [{name:'other'}, {size:1}, {sha256:sha('other')}])
    assert.notEqual(leaf(record), leaf({...record, ...delta}));
  for (const size of [-1,1.1,Number.MAX_SAFE_INTEGER+1,Infinity,'2'])
    assert.throws(() => leaf({...record,size}));
});

test('pair sorting is symmetric, not dependent on UI order', () => {
  assert.equal(pair(leaf(input[0]),leaf(input[1])),pair(leaf(input[1]),leaf(input[0])));
  assert.equal(anchor,build([...input].reverse()).root);
});

test('golden roots exported independently by OpenZeppelin StandardMerkleTree 1.0.8', () => {
  const vectors = {
    1:'0x71adea8747f9151b703cc08aa73f0b3b58ff101fca96be5c1279645c4cd58718',
    2:'0xd0bc7292b2a832dd288ec00cb4f6962cd368e5c93e7d0e775284bfef0b30c948',
    3:'0x0882b57a966986e0b87c44156750aba596dc3bf425ef883665550fd079c1a4d7',
    5:'0xc93428c42715c9537c4ba7963ceae2a156b1f22e25c770d676ef52b2d19e6d07',
    8:'0xbcdde23d2b09fa5829519f988c7650b3923be7c33e0493f636cdb27488dbdde0',
    1024:'0xbfa7a24668e239021c0502d86e5bb6de1f9cf68169a201d0ab83f17faee7fa8d'
  };
  for (const n of Object.keys(vectors)) assert.equal(build(files(Number(n))).root, vectors[n]);
  assert.deepEqual(single.proof,[
    '0x43024ea041216be408f8a21e3f5d86422ecacff580b770ada8108fb8d50bb7e7',
    '0xb92ddbb6cb57aa4654218668d070f2f11f5d53cbb5231967d12aecf6eb0a2756',
    '0x5ee6640022d08bddf20d071e1c0d42f6f392229fc679b8c03829049b9c54446f'
  ]);
});

test('proofs reconstruct the root across irregular complete trees', () => {
  for (const n of [1,2,3,5,7,8,9,15,17,19,27,31,36,50,64,65,167]) {
    const t = build(files(n));
    for (const f of t.files) {
      const proof = t.proofFor(f.name).proof;
      assert.equal(trace(f, proof).at(-1), t.root);
      assert.ok(proof.length <= Math.ceil(Math.log2(n)));
    }
  }
});

test('a selective proof excludes all unrelated names and raw contents', () => {
  const text = JSON.stringify(single);
  assert.ok(!text.includes('sample:'));
  for (const f of input.filter(f => f.name !== single.file.name)) assert.ok(!text.includes(f.name));
  assert.equal(read(single).root, anchor);
  assert.deepEqual(read(single).proofFor(single.file.name), single);
  assert.throws(() => read(single).proofFor('unrelated'));
});

test('a one-file tree has a valid empty proof', () => {
  const t = build([input[0]]);
  const proof = t.proofFor(input[0].name);
  assert.deepEqual(proof.proof,[]);
  assert.equal(read(proof).root, leaf(input[0]));
});

test('reject forged proof, altered metadata, reordered siblings and foreign documents', () => {
  for (const data of [
    null, {}, { ...single, format:'rootfold-proof-v2' }, { ...single, proof:['abc'] },
    { ...single, root:sha('impostor') }, { ...single, proof:single.proof.toReversed() },
    { ...single, proof:Array(11).fill(anchor) }, { ...single, file:input[0] },
    { ...single, unsignedNote:'should not be trusted' }, { ...tree.manifest, files:input.slice(1) },
    { ...tree.manifest, files:input.map(f=>({...f, hidden:true})) }, { ...single, file:rec('e\u0301','') }
  ]) assert.throws(() => read(data));
  assert.throws(() => parseDocument('{bad'));
  assert.throws(() => parseDocument(' '.repeat(MAX_JSON + 1)), /1 MiB/);
});

test('a resubmitted sound document alone cannot establish trust', () => {
  const t = read(tree.manifest);
  assert.equal(inspect(t, input).verdict,'unanchored');
  assert.equal(inspect(t, input, sha('another')).verdict,'different-root');
  assert.equal(inspect(t, input, anchor.toUpperCase()).verdict,'verified');
  assert.equal(inspect(read(single),[single.file],anchor).verdict,'verified');
});

test('detect changed bytes, missing and unexpected files, including a rename', () => {
  const others = input.slice(2).concat(rec(input[0].name,'tampered'),rec('renamed.txt','sample:1'));
  const report = inspect(tree, others, anchor);
  assert.equal(report.verdict,'different-files');
  assert.equal(report.rows[1].sameContentAs,'renamed.txt');
  assert.deepEqual(report.rows.map(row => row.status),['changed','missing','matched','matched','matched','extra']);
  assert.notEqual(trace(others.at(-2),tree.proofFor(input[0].name).proof).at(-1),anchor);
  assert.equal(inspect(tree,input.concat(rec('extra','')),anchor).verdict,'different-files');
});

test('a changed document with its own matching files still fails a pinned reference', () => {
  const forged = build([rec('legit.txt','not legitimate')]);
  assert.equal(inspect(read(forged.manifest),forged.files,anchor).verdict,'different-root');
});

test('root input tolerates prefix and case, never guessing truncated values', () => {
  assert.equal(rootHex(' '+anchor.substring(2).toUpperCase()+' '),anchor);
  for (const bad of ['','0x','z'.repeat(64),'0x123',anchor + '0',anchor.slice(0,-1)]) assert.throws(() => rootHex(bad));
});

test('root-only comparison does not use a self-referential file match', () => {
  assert.equal(inspectRoot(tree).verdict,'unanchored');
  assert.equal(inspectRoot(tree,anchor).verdict,'verified');
  const report = inspectRoot(build(input.slice(1)),anchor);
  assert.equal(report.verdict,'different-root');
  assert.ok(report.rows.every(row=>row.status === 'included' && !row.expected));
});

test('multiple possible renames never create a misleading match', () => {
  const report = inspect(tree,[...input.slice(1),rec('x','sample:0'),rec('y','sample:0')],anchor);
  assert.equal(report.verdict,'different-files');
  assert.equal(report.rows[0].sameContentAs,undefined);
});
