# Rootfold · Offline Merkle proof generator

**Verify one download without revealing the rest of the folder.** Rootfold is a local file integrity checker for people sending datasets, publishing releases or delivering design files. Turn a set of files into one Ethereum-compatible Merkle root. Give a recipient a small proof for a single file or a manifest for the whole delivery. File bytes never leave the browser.

[Open Rootfold.html](./Rootfold.html) → **Download raw file** · [Source ZIP](https://github.com/hailrakedofa/rootfold/archive/refs/heads/main.zip) · [Proof format and test vector](./docs/format.md)

![Rootfold highlighting the three hashes needed to prove a single CSV belongs to eight sample files](./docs/explorer.jpg)

## Quick start

1. Double-click the downloaded **Rootfold.html** to open it in a modern browser. You can go offline first. If you downloaded the source ZIP instead, extract it before opening the HTML.
2. Click **Try a change**. One value in frame 23 of `light-curve.csv` changes without changing the file size.
3. In **Files**, click **Differences**. The list drops from eight files to one. **Inspect path** shows where the hashes diverge. Click **Restore original** to verify the sample again.

No server, account, wallet, browser extension, network call or installation is required. The sample is synthetic, generated locally, and pre-fills its own root for demonstration only.

## Two people, one root

**You publish:** Choose files or drop them onto the workspace. Copy the root to a trusted channel independent of the download, such as a signed release note or a known contract. Select a row and save its proof, or save the manifest for all files. Send the original file(s) separately.

**You receive:** Choose **Verify files**. Open the JSON, paste the independently obtained root, then select your local copies. Missing, unexpected and changed files are listed separately. Select a row for its path or save the comparison as a report. If you have the complete collection and the root alone, choose **Check without JSON**.

### Reviewing a large delivery

Use **Find a file** to search by part of a name. Search ignores case; verification still checks the exact normalized name. If some files match and others do not, **Differences** hides the matches. Combine both filters to investigate one group, such as changed, missing or extra `.csv` files. Press Enter in the search box to focus the selected result, then use ↑, ↓, Home or End to navigate the visible rows. Escape in the search box clears the query without changing **Differences**.

**Filtering only changes the view.** The root, manifest and saved report still cover the full set, including hidden rows. To share just one file’s proof, select that file in **Create proof** and choose **Save file proof**.

| What travels | What it discloses |
| --- | --- |
| Root | One 32-byte commitment to the file set |
| File proof | Target name, size, SHA-256 digest, root and sibling hashes, but no list of unrelated names |
| Manifest | Every committed file’s name, size and SHA-256 digest, plus the root |
| Report | Check result, roots, and local file names and digests. Review it before sharing. |

## Where trust comes from

**A matching file and proof are not enough.** A sender who can replace both can also generate a fresh root. Check the root through a different channel, and use a trusted copy of the verifier. A successful check establishes membership in the specified commitment. It does not identify the uploader, certify a date, scan the file for malware or guarantee the publisher is trustworthy.

The application reads files in 2 MiB chunks, without persistent browser storage. It accepts 1–1,024 files with unique, case-sensitive NFC basenames. Directory paths, timestamps and permissions are ignored. Renaming a file changes the commitment. JSON inputs are capped at 1 MiB. A proof hides other names, but it does not encrypt metadata or prevent guessing predictable inputs.

## Ethereum interoperability

Rootfold double-hashes ABI-encoded leaves with **Ethereum Keccak-256** and builds the complete, sorted-pair tree used by [OpenZeppelin StandardMerkleTree](https://github.com/OpenZeppelin/merkle-tree). Each leaf binds a domain, normalized filename, byte length and content SHA-256. The [wire format](./docs/format.md) includes a reproducible example and the equivalent Solidity expression. Only the cryptographic layout is shared; Rootfold's JSON is not an OpenZeppelin dump.

The app never submits transactions or queries a chain. If a root is already published on-chain, copy it independently from a source you trust.

## Rebuild and test

Use Node.js 22 or later and npm. The first dependency install and browser setup need a connection. End users need neither.

```sh
npm ci --ignore-scripts
npm run build
npm test
npx playwright install chromium
npm run test:browser
npm run test:a11y
```

Set `CHROMIUM` to a compatible local executable to skip the Playwright browser download. The browser tests open the actual HTML over `file://` with networking offline. They cover downloads, fresh-tab import, edits with identical lengths, a forged proof, bad roots, keyboard navigation, resizing down to 320 px, cancellation, and file selection. The browser suite also filters a 1,024-file delivery with a same-length edit and a rename, and checks that hidden rows survive in exports. The accessibility suite checks eighteen views with axe-core; an automated pass is not a substitute for manual accessibility testing.

For a separate cross-check against the reference implementation, install it into an isolated directory:

```sh
npm install --prefix .check --ignore-scripts @openzeppelin/merkle-tree@1.0.8 ethereum-cryptography@3.2.0
npm run test:interop
```

The reference test compares **2,004 proofs across 19 set sizes**, including irregular trees and the 1,024-file limit. It checks both directions: OpenZeppelin verifies Rootfold’s proofs, and Rootfold reconstructs the root from OpenZeppelin's siblings. Neither reference package is shipped in the standalone file. Runtime hash functions are bundled from [@noble/hashes](./THIRD_PARTY_NOTICES.txt).

## Share

> Sending a dataset or a release? Rootfold lets someone verify one file without receiving the rest of the folder. Try changing one value in the offline demo: https://github.com/hailrakedofa/rootfold
