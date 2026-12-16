# Rootfold v1 · File commitment format

## Exact byte rules

- `K` is **Ethereum Keccak-256**, not FIPS SHA3-256. `S` is SHA-256.
- A file name is a case-sensitive, Unicode NFC basename of 1–255 UTF-8 bytes. The app rejects empty or whitespace-only names, `.`, `..`, path separators, unpaired surrogates, Unicode control characters and bidi controls. Names are normalized when files are selected and must already be NFC in JSON. Two normalized names cannot coincide in a set.
- The byte size is a nonnegative JSON integer within the JavaScript safe integer range, encoded as a 32-byte unsigned big-endian word for hashing.
- All digest fields in JSON are lowercase hexadecimal strings representing exactly 32 bytes, with a `0x` prefix. The separate root input also accepts uppercase and unprefixed text.
- A proof or manifest is a UTF-8 JSON object, at most 1 MiB. Do not use duplicate keys. The reader rejects unknown format names and extra fields. File records have exactly `name`, `size`, `sha256` fields.
- A complete set has 1 to 1,024 files. The wire protocol does not bind a directory, timestamp, file mode or MIME type. File contents are not decoded or line-ending-normalized.

## Derivation

```text
domain      = K(utf8("Rootfold/file/v1"))
nameHash    = K(utf8(NFC(basename)))
contentHash = S(fileBytes)
encoded     = abi.encode(bytes32 domain, bytes32 nameHash, uint256 byteLength, bytes32 contentHash)
leaf        = K(K(encoded))
pair(a,b)   = K(min(a,b) || max(a,b))
```

`||` joins the 32-byte values directly; compare the digests as unsigned bytes, not localized strings. The four static ABI words occupy exactly 128 bytes. The domain constant is `0x67938940f0e0158757abdcbd573b110a25f3979497747500f3c1c424956caafb`.

Follow the [OpenZeppelin complete tree construction](https://github.com/OpenZeppelin/merkle-tree/blob/master/src/core.ts). For `n` leaves, allocate a zero-based array of length `2n - 1`. Sort leaf hashes ascending. Put the smallest at the final index, the next at the penultimate index, etc. Fill positions `n - 2` through 0 in descending order using children `2i + 1` and `2i + 2`. The root is at index 0. Never duplicate an odd leaf. The order of file selection is immaterial.

For a leaf at index `i > 0`, its sibling is `i + 1` if `i` is odd, or `i - 1` otherwise. Record the sibling and move to `floor((i - 1)/2)`. Repeat up to the root. A proof is the sibling array in this bottom-up order, with at most ten entries. A single-file commitment uses its leaf as root and an empty proof.

## Example verified against OpenZeppelin

Create five UTF-8 files named `item-0.txt` through `item-4.txt`, containing `sample:0` through `sample:4` respectively, **without a trailing newline**. Each is eight bytes. For `item-1.txt` the selective document is:

```json
{
  "format": "rootfold-proof-v1",
  "root": "0xc93428c42715c9537c4ba7963ceae2a156b1f22e25c770d676ef52b2d19e6d07",
  "file": {
    "name": "item-1.txt",
    "size": 8,
    "sha256": "0x68c46cab7997cfbfb72cfca960dce7090ec835a5523d9700193f80f2b3e59a69"
  },
  "proof": [
    "0x43024ea041216be408f8a21e3f5d86422ecacff580b770ada8108fb8d50bb7e7",
    "0xb92ddbb6cb57aa4654218668d070f2f11f5d53cbb5231967d12aecf6eb0a2756",
    "0x5ee6640022d08bddf20d071e1c0d42f6f392229fc679b8c03829049b9c54446f"
  ]
}
```

Leaf: `0x4af8d6db0234b94b750aa7330d80d4d9ee11a47b1a876d53407860b9d47232fc`. Fold each sibling with `pair`. The final digest must match an independent root. Check the actual filename, length and SHA-256 as well as the proof: a valid proof for an unrelated file proves nothing about your download.

A manifest has fields `format: "rootfold-set-v1"`, `root`, and `files` (an array of file records). Recompute the entire tree from those records, compare to the manifest root, compare local copies to the records, and check the independent root. All four checks matter. A report (`rootfold-report-v1`) is an informational export, **not** a verifiable proof. In root-only mode, a mismatch cannot identify which original records differ.

## Using existing Ethereum tooling

With [OpenZeppelin StandardMerkleTree](https://github.com/OpenZeppelin/merkle-tree) call:

```js
StandardMerkleTree.verify(
  independentRoot,
  ['bytes32', 'bytes32', 'uint256', 'bytes32'],
  [domain, nameHash, String(byteLength), contentHash],
  proof
);
```

An equivalent Solidity check using [MerkleProof](https://github.com/OpenZeppelin/openzeppelin-contracts/blob/master/contracts/utils/cryptography/MerkleProof.sol) is:

```solidity
bytes32 domain = keccak256(bytes("Rootfold/file/v1"));
bytes32 inner = keccak256(abi.encode(domain, nameHash, byteLength, contentHash));
bytes32 leaf = keccak256(abi.encodePacked(inner));
bool belongs = MerkleProof.verify(proof, independentRoot, leaf);
```

Here `nameHash` and `contentHash` are `bytes32`, `byteLength` is `uint256`, and `proof` is `bytes32[]`. The file bytes must still be checked independently off-chain. The standalone app uses no wallet, RPC endpoint or contract. The reference test executes the JavaScript implementation, not a deployed Solidity contract.
