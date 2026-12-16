const sample = (name, body) => new File([body],name,{type:'text/plain'});
const csv = (n, fn) => Array.from({length:n}, (_,i)=>fn(i)).join('\n')+'\n';
const wave = (p,amp) => (Math.sin(p)*amp).toFixed(4);
function drawing(orbits) {
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 600">' +
    '<rect width="600" height="600" fill="#102c32"/><g transform="translate(300 300)" fill="none" stroke="#c1f798">' +
    Array.from({length:orbits},(_,i)=>'<ellipse rx="' + (112+i*4) + '" ry="72" transform="rotate(' +
      i * 180 / orbits + ')"/>').join('') + '</g></svg>';
}

export const changedName = 'light-curve.csv';
export function examples(changed = false) {
  return [
    sample('star-atlas.svg', drawing(35)),
    sample('orbit-track.svg', drawing(16)),
    sample('exposure.csv','frame,seconds\n'+csv(60,i => i+','+(i+1)*15)),
    sample('field-notes.txt','Rootfold sample collection\n\nA fictional set of observations for exploring how the tree works. No measured data.\n'),
    sample('catalog.json',JSON.stringify(Array.from({length:31},(_,i)=>({object:'RF-'+i,x:Number(wave(i,1)),y:Number(wave(i+1.57,1))})),null,2)),
    sample('session.json',JSON.stringify({title:'Quiet sky',source:'simulated',frames:60},null,2)),
    sample(changedName,'frame,magnitude\n'+csv(60,i => i+','+(i===23 && changed?'9.8142':wave(i/10,3.1)))),
    sample('spectrum.csv','nm,flux\n'+csv(180,i => i+400+','+wave(i/8,13)))
  ];
}
