import { sha256 } from '@noble/hashes/sha2.js';
import { keccak_256 } from '@noble/hashes/sha3.js';
import { bytesToHex, concatBytes, hexToBytes } from '@noble/hashes/utils.js';

const encoder = new TextEncoder();
const hex = bytes => '0x' + bytesToHex(bytes);
const raw = value => hexToBytes(value.slice(2));
const keccak = bytes => hex(keccak_256(bytes));
const hashText = text => keccak(encoder.encode(text));
export const DOMAIN = hashText('Rootfold/file/v1');
export const TYPES = ['bytes32', 'bytes32', 'uint256', 'bytes32'];
export const MAX_FILES = 1024;
export const MAX_JSON = 1024 * 1024;
export const CHUNK = 2 * 1024 * 1024;
export const SET = 'rootfold-set-v1';
export const PROOF = 'rootfold-proof-v1';

function requireThat(test, message) {
  if (!test) throw new Error(message);
}

function fields(obj, names) {
  requireThat(obj && typeof obj === 'object' && !Array.isArray(obj) &&
    Object.keys(obj).length === names.length && names.every(key => Object.hasOwn(obj, key)),
    'The document has missing or unexpected fields.');
}

export function normalizedName(input) {
  requireThat(typeof input === 'string', 'A file name is missing.');
  const name = input.normalize('NFC');
  requireThat(name.trim() && !['.', '..'].includes(name) &&
    !/[/\\\p{Cc}\p{Cs}\p{Bidi_Control}]/u.test(name) && encoder.encode(name).length <= 255,
    'Choose plain file names up to 255 UTF-8 bytes, without paths or control characters.');
  return name;
}

export function rootHex(text) {
  requireThat(typeof text === 'string' && /^(?:0x)?[0-9a-f]{64}$/i.test(text.trim()),
    'A root needs exactly 64 hexadecimal digits, optionally starting with 0x.');
  return '0x' + text.trim().toLowerCase().replace(/^0x/, '');
}

function digest(input) {
  requireThat(typeof input === 'string' && /^0x[0-9a-f]{64}$/.test(input),
    'Expected a lowercase 32-byte hash prefixed by 0x.');
  return input;
}

function checkSize(size) {
  requireThat(Number.isSafeInteger(size) && size >= 0, 'Invalid file size.');
  return size;
}

function record(file) {
  fields(file, ['name', 'size', 'sha256']);
  const name = normalizedName(file.name);
  requireThat(name === file.name, 'Proof names must use NFC Unicode normalization.');
  return { name, size: checkSize(file.size), sha256: digest(file.sha256) };
}

export function validateNames(files) {
  requireThat(Array.isArray(files) && files.length && files.length <= MAX_FILES,
    'Choose between 1 and ' + MAX_FILES + ' files.');
  const seen = new Set();
  for (const file of files) {
    const name = normalizedName(file?.name);
    requireThat(!seen.has(name), 'Duplicate name: ' + name + '. Rename one file before continuing.');
    seen.add(name);
    checkSize(file.size);
  }
}

// Large files never need to fit in memory. The browser regains control between chunks.
export async function hashFiles(files, onProgress = () => {}, signal) {
  validateNames(files);
  const total = files.reduce((sum, file) => sum + file.size, 0);
  let done = 0;
  const result = [];
  for (const file of files) {
    signal?.throwIfAborted();
    const name = normalizedName(file.name);
    const h = sha256.create();
    for (let offset = 0; offset < file.size; offset += CHUNK) {
      signal?.throwIfAborted();
      const chunk = new Uint8Array(await file.slice(offset, offset + CHUNK).arrayBuffer());
      signal?.throwIfAborted();
      requireThat(chunk.length === Math.min(CHUNK, file.size - offset), 'The file changed while reading.');
      h.update(chunk);
      done += chunk.length;
      onProgress({ done, total, name });
    }
    result.push({ name, size: file.size, sha256: hex(h.digest()) });
  }
  signal?.throwIfAborted();
  return result;
}

export function abiValues(input) {
  const file = record(input);
  return [DOMAIN, hashText(file.name), String(file.size), file.sha256];
}

export function leaf(input) {
  const [domain, name, size, sha] = abiValues(input);
  // ABI encoding is four 32-byte static words; uint256 is left-padded, big-endian.
  const words = [domain, name, '0x' + BigInt(size).toString(16).padStart(64, '0'), sha];
  return keccak(keccak_256(concatBytes(...words.map(raw))));
}

export function pair(left, right) {
  const a = digest(left), b = digest(right);
  return keccak(concatBytes(...(a < b ? [a, b] : [b, a]).map(raw)));
}

export function trace(file, proof) {
  const path = [leaf(file)];
  for (const sibling of proof) path.push(pair(path.at(-1), sibling));
  return path;
}

export function build(inputs) {
  validateNames(inputs);
  const files = inputs.map(record);
  const ordered = files.map(file => ({ file, hash: leaf(file) }))
    .sort((a, b) => a.hash < b.hash ? -1 : a.hash > b.hash ? 1 : 0);
  // OpenZeppelin StandardMerkleTree convention: reverse-fill a complete heap.
  const heap = new Array(2 * files.length - 1);
  const indices = new Map();
  for (const [rank, entry] of ordered.entries()) {
    const i = heap.length - rank - 1;
    heap[i] = entry.hash;
    indices.set(entry.file.name, i);
  }
  for (let i = files.length - 2; i >= 0; i--) heap[i] = pair(heap[2 * i + 1], heap[2 * i + 2]);
  const root = heap[0];
  function proofFor(name) {
    let i = indices.get(name);
    requireThat(i !== undefined, 'That file is not in the set.');
    const proof = [];
    while (i > 0) {
      proof.push(heap[i % 2 === 1 ? i + 1 : i - 1]);
      i = Math.floor((i - 1) / 2);
    }
    return { format: PROOF, root, file: files.find(f => f.name === name), proof };
  }
  const manifest = { format: SET, root, files };
  return { root, files, manifest, heap, indices, proofFor };
}

export function parseDocument(text) {
  requireThat(typeof text === 'string' && text.length <= MAX_JSON && encoder.encode(text).length <= MAX_JSON,
    'Select a Rootfold JSON document of at most 1 MiB.');
  let data;
  try { data = JSON.parse(text); }
  catch { throw new Error('This file is not readable JSON. Choose a Rootfold proof or manifest.'); }
  if (data?.format === SET) {
    fields(data, ['format', 'root', 'files']);
    const tree = build(data.files);
    requireThat(tree.root === digest(data.root), 'The manifest does not match its own root. Request a fresh copy.');
    return tree;
  }
  requireThat(data?.format === PROOF, 'Choose a Rootfold v1 proof or manifest, not a report or an ordinary file.');
  fields(data, ['format', 'file', 'root', 'proof']);
  const file = record(data.file);
  const root = digest(data.root);
  requireThat(Array.isArray(data.proof) && data.proof.length <= Math.ceil(Math.log2(MAX_FILES)),
    'Invalid proof length.');
  const proof = data.proof.map(digest);
  requireThat(trace(file, proof).at(-1) === root, 'The proof does not match its own root. Request a fresh copy.');
  return {
    root, files: [file],
    proofFor(name) {
      requireThat(name === file.name, 'That file is not in this proof.');
      return { format: PROOF, root, file, proof };
    }
  };
}

// With an independent root and every file, no publisher-provided JSON is necessary.
// A mismatch in this mode cannot isolate which file changed.
export function inspectRoot(tree, trustedRoot = '') {
  const anchor = trustedRoot.trim() ? rootHex(trustedRoot) : null;
  const verdict = !anchor ? 'unanchored' : anchor === tree.root ? 'verified' : 'different-root';
  const rows = tree.files.map(actual => ({ name:actual.name, actual, status:'included' }));
  return { format:'rootfold-report-v1', mode:'root-only', verdict, root:tree.root, trustedRoot:anchor, rows };
}

export function inspect(tree, supplied, trustedRoot = '') {
  if (supplied.length) validateNames(supplied);
  const actual = new Map(supplied.map(record).map(item => [item.name, item]));
  const anchor = trustedRoot.trim() ? rootHex(trustedRoot) : null;
  const rows = tree.files.map(expected => {
    const found = actual.get(expected.name);
    actual.delete(expected.name);
    const status = !found ? 'missing'
      : found.size === expected.size && found.sha256 === expected.sha256 ? 'matched' : 'changed';
    return { name: expected.name, status, expected, actual: found ?? null };
  });
  for (const file of actual.values()) {
    rows.push({ name: file.name, status: 'extra', expected: null, actual: file });
  }
  // Offer a rename hint only for one unambiguous digest, never as a match.
  const extraByDigest = new Map();
  const key = f => f.size + ':' + f.sha256;
  for (const row of rows) {
    if (row.status !== 'extra') continue;
    const k = key(row.actual);
    extraByDigest.set(k,extraByDigest.has(k) ? null : row.name);
  }
  for (const row of rows) {
    if (row.status !== 'missing') continue;
    const match = extraByDigest.get(key(row.expected));
    if (match) row.sameContentAs = match;
  }
  const same = rows.every(row => row.status === 'matched');
  const verdict = anchor && anchor !== tree.root ? 'different-root'
    : !same ? 'different-files' : anchor ? 'verified' : 'unanchored';
  return { format: 'rootfold-report-v1', verdict, root: tree.root, trustedRoot: anchor, rows };
}
