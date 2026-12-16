import { build, hashFiles, inspect, inspectRoot, parseDocument, trace, rootHex, MAX_FILES, MAX_JSON, validateNames } from './merkle.js';
import { examples, changedName } from './demo.js';
import { chart, displayOrder } from './chart.js';
import { fileIcon, icon } from './icons.js';

const $ = id => document.getElementById(id);
const show = (id, yes) => $(id).hidden = !yes;
const set = (id, text) => $(id).textContent = text;
const label = (id, symbol, text) => $(id).innerHTML = icon(symbol) + text;
const listen = (id, fn) => $(id).addEventListener('click', fn);
const escape = s => String(s).replace(/[&<>"']/g, c =>
  ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' })[c]);
const niceSize = n => {
  const unit = n ? Math.min(Math.floor(Math.log(n) / Math.log(1024)),4) : 0;
  return (n/1024**unit).toFixed(unit ? 1 : 0) + ' ' + ['B','KiB','MiB','GiB','TiB'][unit];
};
const plural = (n, word) => n + ' ' + word + (n===1 ? '' : 's');

for (const el of document.querySelectorAll('[data-i]')) el.outerHTML = icon(el.dataset.i);
const states = { create:blank(), verify:blank() };
let mode = 'create';
let rows = [];
let report;
let pending;
let noteTimer;
let exampleTree;
const demoFiles = examples();
const current = () => states[mode];
const checking = () => mode === 'verify';

function blank() {
  return { tree:null, selected:null, sample:false, actual:[], anchor:'', docName:'', changed:false, direct:false,
    query:'', differencesOnly:false };
}

function notify(text) {
  clearTimeout(noteTimer);
  set('notice',text);
  noteTimer = setTimeout(()=>set('notice',''),3400);
}

function warn(message = '') {
  set('problem',message);
  show('error',!!message);
}

function run(task) {
  if (pending) return;
  const controller = new AbortController();
  pending = controller;
  set('working','Reading local files…');
  $('progress').value = 0;
  show('busy',true);
  const lock = document.querySelectorAll('header, .intro, #setup, #board, #result, #empty');
  lock.forEach(el => el.inert = true);
  warn();
  task(controller.signal).catch(ex => {
    if (ex.name === 'AbortError') notify('Cancelled. No partial results saved.');
    else warn(ex instanceof DOMException ? 'Could not read this file. Check access and try again.' : ex.message);
  }).finally(()=>{
    pending = null;
    lock.forEach(el => el.inert = false);
    show('busy',false);
    render();
  });
}

function progress({done,total,name}) {
  set('working','Hashing ' + name + ' · ' + niceSize(done) + ' / ' + niceSize(total));
  $('progress').value = total ? done / total : 1;
}

function selectMode(next) {
  mode = next;
  warn();
  render();
}

function clearWorkspace() {
  states[mode] = blank();
  warn();
  render();
}

function demoCreate() {
  states.create = { ...blank(), tree:exampleTree, selected:changedName, sample:true };
  selectMode('create');
}

function demoCheck(changed) {
  run(async signal => {
    const actual = await hashFiles(examples(changed),progress,signal);
    states.verify = { ...blank(), sample:true, tree:exampleTree, selected:changedName,
      actual, anchor:exampleTree.root, docName:'Sample manifest', changed };
    mode = 'verify';
  });
}

function chooseFiles() {
  if (checking() && !current().tree && !current().direct) return $('document').click();
  $('files').click();
}

function loadJSON(file) {
  if (!file) return;
  run(async signal => {
    // Never leave a stale green result on screen if a replacement is rejected.
    const prev = states.verify;
    states.verify = { ...blank(), anchor:prev.sample ? '' : prev.anchor };
    if (file.size > MAX_JSON) throw new Error('Choose a Rootfold JSON file of at most 1 MiB.');
    const text = await file.text();
    signal.throwIfAborted();
    const tree = parseDocument(text);
    Object.assign(states.verify,{tree, docName:file.name});
  });
}

function accept(input) {
  if (!input.length || pending) return;
  const files = Array.from(input);
  if (checking() && !current().tree && !current().direct) {
    if (files.length !== 1) return warn('First choose one proof or manifest JSON file.');
    return loadJSON(files[0]);
  }
  if (checking() && current().sample) {
    return warn('Choose “Check your files” to open your own proof or manifest first.');
  }
  run(async signal => {
    const state = current();
    if (checking()) {
      state.actual = [];
      state.query = '';
      state.differencesOnly = false;
      if (state.direct) state.tree = null;
      const records = await hashFiles(files,progress,signal);
      if (state.direct) state.tree = build(records);
      state.actual = records;
      state.selected = null;
    } else {
      const old = state.sample ? [] : state.tree?.files ?? [];
      validateNames([...old,...files]);
      const records = await hashFiles(files,progress,signal);
      states.create = { ...blank(), tree:build([...old,...records]), selected:records[0].name };
    }
  });
}

function remove(name) {
  const files = states.create.tree.files.filter(f => f.name !== name);
  if (!files.length) return clearWorkspace();
  states.create.tree = build(files);
  warn();
  render();
  ($('file-list').querySelector('[aria-pressed="true"]') || $('find')).focus();
}

function updateReport() {
  const state = current();
  let bad = false;
  if (state.anchor.trim()) {
    try { rootHex(state.anchor); } catch { bad = true; }
  }
  $('anchor').setAttribute('aria-invalid',String(bad));
  set('anchor-note',bad ? 'Enter 64 hex digits, with or without 0x.' : state.sample ?
    'Prefilled only for this example.' : 'Get it from a separate, trusted source.');
  show('result',false);
  if (!state.tree) return;
  report = state.direct ? inspectRoot(state.tree,bad ? '' : state.anchor)
    : inspect(state.tree,state.actual,bad ? '' : state.anchor);
  const checkingFiles = state.actual.length > 0;
  const mismatched = report.verdict === 'different-root';
  if (!checkingFiles && !mismatched) return;
  let tone = 'bad';
  let heading, details;
  if (mismatched) {
    heading = 'Different root';
    details = state.direct ? 'The full set differs. Check the file names and contents. A manifest can identify individual differences.' :
      'This document does not match your independent root. Do not rely on its file list.';
  } else if (report.verdict === 'different-files') {
    const stats = ['changed','missing','extra','matched'].map(s => [s,report.rows.filter(r=>r.status===s).length]);
    const count = stats.slice(0,3).reduce((sum,entry)=>sum+entry[1],0);
    heading = plural(count,'difference') + ' found';
    details = stats.filter(([,n])=>n>0).map(([s,n])=>n+' '+s).join(' · ') +
      (state.sample ? '. One value in frame 23 was edited.' : !report.trustedRoot ? '. Root not confirmed.' : '.');
  } else if (report.verdict === 'unanchored') {
    tone = 'wait';
    heading = state.direct ? 'Root computed, not yet verified' : 'Files match the document, not yet verified';
    details = 'Paste the publisher’s root from an independent source to finish verification.';
  } else {
    tone = 'ok';
    heading = state.sample ? 'Sample restored' : 'Verified against your root';
    details = plural(report.rows.length,'file') + (report.rows.length===1 ? ' matches' : ' match') + ' by name, byte size and SHA-256. This is not a safety scan.';
  }
  $('result').className = tone;
  $('symbol').innerHTML = icon(tone === 'ok' ? 'verify' : 'alert');
  set('verdict',heading);
  set('summary',details);
  show('save-report',checkingFiles && !bad);
  show('result',true);
}

function render() {
  const state = current();
  const verify = checking();
  const tree = state.tree;
  $('create').setAttribute('aria-pressed',String(!verify));
  $('verify').setAttribute('aria-pressed',String(verify));
  set('heading',verify ? 'Check a delivery.' : 'Many files, one fingerprint.');
  set('subheading',state.direct ? 'Rebuild the root from every file and compare it to a reference you trust.' : verify ?
    (state.sample ? 'Test a one-value edit, then restore the original and compare both roots.' :
      'Match your files to a proof and a root you trust.') :
    'Prove a file belongs to a set without handing over the rest.');
  show('setup',verify);
  show('result',false);
  show('choose',!verify || state.sample || state.direct || tree);
  show('demo',state.sample || (!tree && !state.direct));
  show('direct',verify && !state.direct && !tree);
  if (!verify) {
    label('choose','plus',!tree || state.sample ? 'Choose files' : 'Add files');
    label('demo',state.sample?'swap':'layers',state.sample?'Try a change':'Load sample');
  } else {
    label('choose',state.sample?'folder':'x',state.sample?'Check your files':'Start over');
    label('demo','swap',!state.sample ? 'Try the demo' : state.changed ? 'Restore original' : 'Try a change');
    set('source-label',state.direct?'Whole set mode':'Proof or manifest');
    label('load','upload',state.direct?'Use JSON':state.sample?'Sample manifest':tree?'Replace JSON':'Open JSON');
    $('load').title = state.docName;
    label('compare','folder',state.sample?'Sample files':state.actual.length?'Replace files':'Choose files');
    $('load').disabled = state.sample;
    $('compare').disabled = (!tree && !state.direct) || state.sample;
    $('anchor').value = state.anchor;
    $('anchor').readOnly = state.sample;
    updateReport();
  }
  show('board',!!tree);
  show('empty',!tree);
  $('find').value = state.query;
  if (!tree) {
    set('empty-title',state.direct ? 'Select the entire delivery' : verify ? 'Open a proof or manifest' : 'Drop files here');
    set('empty-copy',state.direct ? 'Without JSON, Rootfold can compare a whole set to the independent root, but cannot tell which file changed.' :
      verify ? 'Start with a Rootfold JSON file from the publisher. Have only the root? Check the complete set without JSON.' :
      'Choose up to ' + MAX_FILES + ' unique names. File contents stay on this device.');
    set('empty-action',verify && !state.direct?'Choose JSON':'Choose files');
    rows = [];
    $('file-list').replaceChildren();
    $('chart').replaceChildren();
    set('selection','');
    set('root','');
    return;
  }
  const order = displayOrder(tree);
  if (verify) {
    const byName = new Map(report.rows.map(r => [r.name,r]));
    rows = order.map(f => byName.get(f.name)).concat(report.rows.filter(r=>r.status === 'extra'));
    if (state.direct) rows = rows.map(r=>({...r,expected:r.actual}));
    if (!state.actual.length) rows = rows.map(r=>({...r,status:'waiting'}));
  } else {
    rows = order.map(f=>({ name:f.name, expected:f, actual:null, status:'ready' }));
  }
  if (!rows.some(r => r.name === state.selected))
    state.selected = (rows.find(r=>r.status==='changed') || rows.find(r=>r.status==='missing') || rows[0]).name;
  show('filters',rows.length > 1 || !!state.query);
  show('differences',rows.some(isDifference) && rows.some(r=>r.status==='matched'));
  show('example',state.sample);
  show('reset',!verify && !state.sample);
  set('hint',state.direct?'All files · no JSON':verify ? (!tree.manifest ? 'Single-file proof' : 'Full manifest') :
    state.sample ? 'Select a file to follow its path.' : 'Drop more files or select a row.');
  if (verify && !state.sample && !state.direct) $('hint').textContent += ' · ' + state.docName;
  const list = $('file-list');
  list.classList.toggle('large',rows.length>=100);
  list.innerHTML = rows.map((r,i) => {
    const name = escape(r.name);
    const size = niceSize((r.actual || r.expected).size);
    return '<div class="row ' + r.status + '" data-index="' + i + '">' +
      '<button class="file" aria-pressed="false" title="' + name + '">' +
      '<span class="num">' + String(i+1).padStart(2,'0') + '</span>' +
      '<span class="kind ' + fileIcon(r.name) + '">' + icon(fileIcon(r.name)) + '</span>' +
      '<bdi>' + name + '</bdi>' +
      (verify ? '<span class="result-tag">' + r.status + '</span>' : '<span class="size">' + size + '</span>') +
      '</button>' + (!verify && !state.sample ? '<button class="delete" aria-label="Remove ' +
        name + '" title="Remove file">' + icon('remove') + '</button>' : '') + '</div>';
  }).join('');
  filterList(true);
}

function isDifference(row) {
  return ['changed','missing','extra'].includes(row.status);
}

// Keep the original row indices: diagram ranks, proofs and exports always refer to the full set.
function filterList(redraw = false) {
  const state = current();
  const query = state.query.normalize('NFC').toLowerCase();
  const previous = state.selected;
  let first, count = 0, selectedVisible = false;
  const items = $('file-list').querySelectorAll('.row');
  for (const [i,row] of rows.entries()) {
    const hidden = (state.differencesOnly && !isDifference(row)) ||
      (query.length > 0 && !row.name.toLowerCase().includes(query));
    if (items[i].hidden !== hidden) items[i].hidden = hidden;
    if (!hidden) {
      first ??= row.name;
      selectedVisible ||= row.name === previous;
      count++;
    }
  }
  if (!selectedVisible) state.selected = first ?? null;
  // Avoid announcing the same live-region text again on every keystroke.
  const total = count===rows.length ? String(count) : count+' of '+rows.length;
  const action = count===rows.length ? 'Save report' : 'Save full report';
  if ($('count').textContent !== total) set('count',total);
  if (checking() && $('save-report').textContent !== action) label('save-report','download',action);
  $('differences').setAttribute('aria-pressed',String(state.differencesOnly));
  $('differences').title = state.differencesOnly ? 'Show all statuses' : 'Show only changed, missing and extra files';
  show('no-results',count===0);
  if (redraw || state.selected !== previous) paintPath();
  else revealSelection();
}

function clearFilters() {
  current().query = $('find').value = '';
  current().differencesOnly = false;
  filterList();
}

function revealSelection() {
  const list = $('file-list');
  const active = list.querySelector('[aria-pressed=true]');
  if (active && (active.offsetTop + active.offsetHeight > list.scrollTop + list.clientHeight || active.offsetTop < list.scrollTop))
    list.scrollTop = Math.max(0,active.offsetTop - 60);
}

function paintPath() {
  const state = current();
  const row = rows.find(r=>r.name===state.selected);
  const tree = state.tree;
  const verify = checking();
  const list = $('file-list');
  const changed = row?.status === 'changed';
  list.querySelector('[aria-pressed=true]')?.setAttribute('aria-pressed','false');
  set('selection',row?.name ?? '');
  $('selection').title = row?.name ?? '';
  $('diagram').classList.toggle('different',!!row && (changed || !row.expected));
  set('root-name',state.direct?'LOCAL ROOT':verify?'DOCUMENT ROOT':'MERKLE ROOT');
  show('recomputed',changed);
  set('alternate',changed ? trace(row.actual,tree.proofFor(row.name).proof).at(-1) : '');
  set('root',tree.root);
  show('copy',!verify);
  show('proof',!verify);
  $('proof').disabled = !row;
  show('sample-file',!!row && state.sample && !verify);
  show('manifest',!verify);
  show('inspect',!!row?.expected);
  show('key-label',!!row?.expected);
  show('steps',!!row);
  if (!row) {
    set('map-name','FILE SEARCH');
    show('sibling-label',false);
    $('chart').innerHTML = '<div class="absent">' + icon('search') + '<strong>No matching files</strong><p>Change the search or clear the filters.</p></div>';
    set('advice','Filters only affect the list. The root and any exported '+ (verify?'report':'manifest') +' still cover the full set.');
    return;
  }
  list.children[rows.indexOf(row)].querySelector('.file').setAttribute('aria-pressed','true');
  revealSelection();
  const absent = row.status === 'missing' || row.status === 'waiting';
  set('map-name',changed ? 'RECALCULATED PATH' : absent ? 'EXPECTED PATH' : 'INCLUSION PATH');
  set('key-label',changed?'Changed path':absent?'Expected path':'Selected path');
  if (row.expected) {
    const proof = tree.proofFor(row.name);
    set('steps',(state.sample?'Sample · ':'') + plural(proof.proof.length,'step'));
    show('sibling-label',proof.proof.length>0);
    $('chart').innerHTML = chart(tree,row);
    set('advice',state.direct ? 'This path is built from your local files only. Compare the complete root above.' :
      row.sameContentAs ? 'Same bytes under another name: ' + row.sameContentAs + '. Restore the original name, then check again.' :
      changed ? 'Replacing just this file changes the root. Inspect the path to compare each hash.' :
      absent ? 'This is the path in the document. No local copy matched this name yet.' :
      verify ? 'The path checks membership. Only an independent root establishes a reference.' :
      'A proof lists just the selected file. The manifest lists every file. Share the root separately.');
  } else {
    set('map-name','UNEXPECTED FILE');
    set('steps','No proof');
    show('sibling-label',false);
    $('chart').innerHTML = '<div class="absent">' + icon('alert') +
      '<strong>Not in this document</strong><p>Check the file name or request a matching proof.</p></div>';
    set('advice','Extra files are not covered by this root. Verify only the intended set.');
  }
}

function selectRow(i) {
  if (!rows[i]) return;
  // A click on the full diagram may point outside the filtered list.
  if ($('file-list').children[i].hidden) clearFilters();
  current().selected = rows[i].name;
  paintPath();
}

function saveBlob(name,blob) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}

function saveJSON(name,obj) {
  saveBlob(name, new Blob([JSON.stringify(obj,null,2)+'\n'],{type:'application/json'}));
}

async function copyRoot() {
  const text = current().tree.root;
  try {
    await navigator.clipboard.writeText(text);
    notify('Root copied. Share it through a separate trusted channel.');
  } catch {
    const range = document.createRange();
    range.selectNodeContents($('root'));
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    notify('Root selected. Use your device’s Copy command.');
  }
}

function dialog(title,content) {
  set('detail-title',title);
  $('detail-body').innerHTML = content;
  $('details').showModal();
  $('details').scrollTop = 0;
}

function detail() {
  const state = current();
  const row = rows.find(r=>r.name===state.selected);
  if (!row?.expected) return;
  const proof = state.tree.proofFor(row.name).proof;
  const expected = trace(row.expected,proof);
  const actual = row.actual ? trace(row.actual,proof) : null;
  const different = row.status === 'changed';
  const showHash = (a,b) => '<code>' + a + '</code>' + (b && a !== b ?
    '<small>Local copy</small><code class="bad-hash">' + b + '</code>':'');
  const step = (title,content) => '<div class="hash-step"><h3>' + title + '</h3>' + content + '</div>';
  const doc = state.tree.manifest ? 'manifest' : 'proof';
  const body = '<h3><bdi>' + escape(row.name) + '</bdi></h3><p>' +
    (state.direct ? 'Calculated from local files only. These hashes do not independently verify a file without the publisher’s root.' :
      different ? 'The recorded hash is shown first. The edited file changes every parent above its leaf, even if its size is identical.' :
      actual ? 'Local file hashes match this ' + doc + '. Check the independent root before relying on it.' :
      checking() ? 'Showing the expected path only. No local copy was checked for this file.' :
      'The name, size and content digest form the leaf. Only the sibling hashes travel with a proof.') + '</p>' +
    step('File size in bytes',String(row.expected.size)+(different?' · Local copy: '+row.actual.size:'')) +
    step('SHA-256 of file bytes',showHash(row.expected.sha256,row.actual?.sha256)) +
    step('Leaf · double Keccak-256',showHash(expected[0],actual?.[0])) +
    proof.map((s,i)=>step('Step ' + (i+1) + ' · sibling',showHash(s) +
      '<small>' + (i===proof.length-1?'Computed root':'Combined hash') + '</small>' +
      showHash(expected[i+1],actual?.[i+1]))).join('') +
    (proof.length===0?'<p>There is just one file. Its leaf is the root; no siblings are needed.</p>':'') +
    '<p>At each step, sort the two 32-byte hashes by value, concatenate and hash with Ethereum Keccak-256.</p>';
  dialog('Proof path',body);
}

function guide() {
  dialog('How to use Rootfold',
    '<h3>Publish a delivery</h3><p>Choose up to 1,024 files with unique names. Dropping files also works. ' +
    'Your first selection replaces the sample. Add files or remove a row to build a new root.</p>' +
    '<p>Save a proof to share one file’s name, size, digest and sibling hashes. Save a manifest for the full list. ' +
    'Send the actual files separately: neither JSON contains the original bytes.</p>' +
    '<h3>Check a download</h3><p>Switch to Verify files. Open the JSON, paste a root from a separate source you trust ' +
    '(for example a signed release or a known contract), then choose the original file or the complete set. ' +
    'Selecting new copies replaces the previous batch. Select a row and inspect its path to diagnose differences. ' +
    'If you have the complete file set and an independent root but no JSON, choose Check without JSON. A mismatch in this mode cannot pinpoint the changed file.</p>' +
    '<h3>Know the limits</h3><p>Anyone can make a new file and a matching proof. Do not take the root from the same ' +
    'document as your only evidence. A match is not proof of authorship, safety or publication time.</p>' +
    '<p>Only file names, sizes and contents are committed. Names are case-sensitive and Unicode NFC-normalized. ' +
    'Paths and timestamps are ignored. A rename appears as a missing name plus an extra one. ' +
    'Reports reveal your local filenames and digests; share them carefully.</p>' +
    '<h3>Find a file</h3><p>Search by part of a name. Search ignores case, but verification does not. ' +
    'When a comparison includes matches and differences, select Differences to hide the matches. ' +
    'Press Enter to focus the selection or Escape to clear the search. Filters never change the root, manifest or report. ' +
    'A file proof always belongs to the selected row.</p>' +
    '<h3>Works offline</h3><p>Files stay in this tab. No wallet, network, blockchain writes or storage are needed. ' +
    'Closing or reloading clears this workspace. SHA-256 covers the bytes. Double-hashed leaves and sorted Keccak-256 ' +
    'pairs follow OpenZeppelin StandardMerkleTree. Use a trusted copy of this app.</p>');
}

listen('create',()=>selectMode('create'));
listen('verify',()=>selectMode('verify'));
listen('guide',guide);
listen('inspect',detail);
listen('close',()=>$('details').close());
$('details').addEventListener('close',()=>{$('detail-body').replaceChildren();});
listen('cancel',()=>pending?.abort());
listen('dismiss',()=>warn());
listen('reset',clearWorkspace);
listen('choose',()=> checking() ? clearWorkspace() : chooseFiles());
listen('empty-action',chooseFiles);
listen('direct',()=>{
  states.verify = { ...blank(), direct:true, anchor:states.verify.anchor };
  warn();
  render();
  $('anchor').focus();
});
listen('load',()=>$('document').click());
listen('compare',chooseFiles);
listen('demo',()=>{
  if (checking()) return demoCheck(!current().changed);
  if (!current().sample) return demoCreate();
  demoCheck(true);
});
listen('copy',copyRoot);
listen('proof',()=>{
  const {tree,selected} = current();
  saveJSON('rootfold-' + tree.root.slice(2,10) + '-' + tree.indices.get(selected) + '.proof.json',tree.proofFor(selected));
});
listen('manifest',()=>{
  const {tree} = current();
  saveJSON('rootfold-' + tree.root.slice(2,10) + '.manifest.json',tree.manifest);
});
listen('save-report',()=>saveJSON('rootfold-' + current().tree.root.slice(2,10) + '.report.json',report));
listen('sample-file',()=>{
  const file = demoFiles.find(f=>f.name===current().selected);
  if (file) saveBlob(file.name,file);
});

$('anchor').addEventListener('input',()=>{
  current().anchor = $('anchor').value;
  updateReport();
});
$('files').addEventListener('change',e=>{
  accept(e.target.files);
  e.target.value = '';
});
$('document').addEventListener('change',e=>{
  loadJSON(e.target.files[0]);
  e.target.value = '';
});
$('find').addEventListener('input',()=>{
  current().query = $('find').value;
  filterList();
});
$('find').addEventListener('keydown',e=>{
  if (e.isComposing) return;
  if (e.key==='Escape' && current().query) {
    e.preventDefault();
    current().query = $('find').value = '';
    filterList();
  }
  if (e.key==='Enter' || e.key==='ArrowDown') {
    e.preventDefault();
    $('file-list').querySelector('[aria-pressed=true]')?.focus();
  }
});
listen('differences',()=>{
  current().differencesOnly = !current().differencesOnly;
  filterList();
});
listen('clear-filters',()=>{
  clearFilters();
  $('find').focus();
});
$('file-list').addEventListener('click',e=>{
  const row = e.target.closest('[data-index]');
  if (!row) return;
  const index = Number(row.dataset.index);
  if (e.target.closest('.delete')) return remove(rows[index].name);
  selectRow(index);
  if (e.detail && window.innerWidth <= 900 && $('diagram').getBoundingClientRect().bottom < 20)
    $('diagram').scrollIntoView({block:'start'});
});
$('file-list').addEventListener('keydown',e=>{
  const button = e.target.closest('.file');
  if (!button || !['ArrowUp','ArrowDown','Home','End'].includes(e.key)) return;
  e.preventDefault();
  const visible = [...$('file-list').querySelectorAll('.row:not([hidden]) .file')];
  const i = visible.indexOf(button);
  const to = e.key==='End'?visible.length-1:e.key==='Home'?0:i+(e.key==='ArrowUp'?-1:1);
  const next = visible[to];
  if (next) { selectRow(Number(next.parentElement.dataset.index)); next.focus(); }
});
$('chart').addEventListener('click',e=>{
  const node = e.target.closest('[data-rank]');
  if (node) selectRow(Number(node.dataset.rank));
});

let dragDepth = 0;
document.addEventListener('dragenter',e=>{
  if (!e.dataTransfer.types.includes('Files') || pending || $('details').open) return;
  dragDepth++;
  set('drop-label',checking() && !current().tree && !current().direct ? 'Drop a proof or manifest' :
    checking() ? 'Replace local copies' : 'Add files to your set');
  show('drop',true);
});
document.addEventListener('dragover',e=>{ if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
document.addEventListener('dragleave',()=>{
  dragDepth = Math.max(0,dragDepth-1);
  if (!dragDepth) show('drop',false);
});
document.addEventListener('drop',e=>{
  e.preventDefault();
  dragDepth = 0;
  show('drop',false);
  if (pending || $('details').open) return;
  if (Array.from(e.dataTransfer.items).some(item=>item.webkitGetAsEntry?.()?.isDirectory))
    return warn('Select individual files, not folders. Directory paths are not committed.');
  accept(e.dataTransfer.files);
});

run(async signal=>{
  exampleTree = build(await hashFiles(demoFiles,progress,signal));
  demoCreate();
});
