const paths = {
  layers: '<path d="m12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5"/>',
  verify: '<path d="m12 2 8 3v6q0 7-8 11-8-4-8-11V5zM8 12l3 3 5-6"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 5.1 2.2c-1.3 1-2.1 1.4-2.1 2.8M12 17h.01"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2.5"/><path d="M8 10V7a4 4 0 0 1 8 0v3M12 15v2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  swap: '<path d="m17 3 4 4-4 4m4-4H4m3 6-4 4 4 4m-4-4h17"/>',
  download: '<path d="M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  upload: '<path d="M12 15V3m-5 5 5-5 5 5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4"/>',
  folder: '<path d="M3 19V6a2 2 0 0 1 2-2h5l2 3h7a2 2 0 0 1 2 2v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1zm0-8h18"/>',
  x: '<path d="m6 6 12 12M6 18 18 6"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 5V4a1 1 0 0 0-1-1H5a2 2 0 0 0-2 2v10a1 1 0 0 0 1 1h1"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6m0 4h.01"/>',
  search: '<circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6"/>',
  filter: '<path d="M3 5h18M6 12h12M9 19h6"/>',
  inspect: '<circle cx="10" cy="10" r="6.5"/><path d="m15 15 6 6M7.5 10h5m-2.5-2.5v5"/>',
  code: '<path d="M9 3H7a2 2 0 0 0-2 2v4l-2 3 2 3v4a2 2 0 0 0 2 2h2M15 3h2a2 2 0 0 1 2 2v4l2 3-2 3v4a2 2 0 0 1-2 2h-2"/>',
  table: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18m-11-5v10"/>',
  picture: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="9" r="1.5"/><path d="m3 18 5-5 3 3 5-6 5 5"/>',
  text: '<path d="M6 3h8l5 5v13H5V3h1m8 0v6h5M8 13h8M8 17h6"/>',
  remove: '<path d="M4 6h16M9 6V3h6v3M6 6l1 15h10l1-15m-8 5v5m4-5v5"/>'
};
export function icon(name) {
  return '<svg class="ico" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.75" fill="none" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + '</svg>';
}
export function fileIcon(name) {
  const type = name.toLowerCase().split('.').at(-1);
  if (['csv','tsv','xls','xlsx'].includes(type)) return 'table';
  if (['jpg','jpeg','svg','png','webp','avif'].includes(type)) return 'picture';
  if (['json','xml','ts','js','html','py'].includes(type)) return 'code';
  return 'text';
}
