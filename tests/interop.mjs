import { createRequire } from 'node:module';
const ref = createRequire(new URL('../.check/package.json', import.meta.url));
const { StandardMerkleTree } = ref('@openzeppelin/merkle-tree');
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const { keccak256 } = ref('ethereum-cryptography/keccak.js');
import { build, abiValues, TYPES, trace } from '../src/merkle.js';
const hk = s => '0x' + Buffer.from(keccak256(Buffer.from(s))).toString('hex');
let all = 0;
for (const n of [1,2,3,4,5,6,7,8,9,15,16,17,31,32,33,91,199,501,1024]) {
  const files = Array.from({length:n}, (_,i) => {
    const body = 'sample:'+i;
    return { name:'item-'+i+'.txt', size:Buffer.byteLength(body), sha256:'0x'+createHash('sha256').update(body).digest('hex') };
  });
  const vals = files.map(file => [hk('Rootfold/file/v1'),hk(file.name),String(file.size),file.sha256]);
  const oz = StandardMerkleTree.of(vals, ['bytes32','bytes32','uint256','bytes32']);
  const ours = build(files);
  assert.equal(ours.root, oz.root);
  for (const [i, f] of files.entries()) {
    assert.deepEqual(abiValues(f), vals[i]);
    assert.deepEqual(ours.proofFor(f.name).proof, oz.getProof(i));
    assert(StandardMerkleTree.verify(ours.root, TYPES, vals[i], ours.proofFor(f.name).proof));
    assert.equal(trace(f, oz.getProof(i)).at(-1), ours.root);
    all++;
  }
  if (n <= 9 || n === 1024) console.log(n, oz.root);
  if (n === 5) console.log(oz.getProof(1));
}
console.log('Verified',all,'proofs in both directions.');
