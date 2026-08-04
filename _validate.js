const fs = require('fs');
const vm = require('vm');

const BACKUP = 'C:/Users/user/dpharm-prep/DPharm_Master_Prep.backup-cdn.html';
const BABEL = 'C:/Users/user/AppData/Local/Temp/opencode/babel.min.js';
const DATA_END_MARKER = '/*__DATA_ROADMAP__*/';

const html = fs.readFileSync(BACKUP, 'utf8');

// Extract the text/babel app script
const startMark = '<script type="text/babel" data-presets="react">';
const si = html.indexOf(startMark);
if (si < 0) { console.error('App script start not found'); process.exit(1); }
const scriptStart = si + startMark.length;
const ei = html.indexOf('</script>', scriptStart);
if (ei < 0) { console.error('App script end not found'); process.exit(1); }
const appJs = html.slice(scriptStart, ei);

console.log('App script length: ' + appJs.length);

// Babel transform (syntax + JSX check)
const Babel = require(BABEL);
let compiled;
try {
  compiled = Babel.transform(appJs, { presets: [['react', {}]], filename: 'app.jsx' }).code;
  console.log('Babel transform: OK (' + compiled.length + ' chars)');
} catch (e) {
  console.error('Babel transform FAILED:');
  console.error(e.message.split('\n').slice(0, 8).join('\n'));
  process.exit(1);
}

// Evaluate only the DATA-definition portion (up to DATA_END_MARKER) to validate data structures
const dataPart = appJs.slice(0, appJs.indexOf(DATA_END_MARKER) + DATA_END_MARKER.length);
const ReactStub = {
  createElement: (...a) => ({ __elem: a }),
  Fragment: 'Fragment'
};
const sandbox = {
  React: ReactStub,
  console,
  Math,
  Date,
  __OUT: null
};
vm.createContext(sandbox);
const evalCode = Babel.transform(dataPart, { presets: [['react', {}]], filename: 'data.jsx' }).code
  + '\n;globalThis.__OUT = DATA;';
try {
  vm.runInContext(evalCode, sandbox, { filename: 'data-eval.js' });
} catch (e) {
  console.error('DATA eval FAILED:');
  console.error(e.message.split('\n').slice(0, 8).join('\n'));
  process.exit(1);
}

const DATA = sandbox.__OUT;
console.log('\n=== DATA STATS ===');
console.log('Subjects: ' + DATA.subjects.length);
let tq = 0, tqz = 0, tfc = 0;
for (const s of DATA.subjects) {
  tq += s.questions.length;
  tqz += (s.quiz || []).length;
  tfc += (s.flashcards || []).length;
  console.log('  ' + s.id + ': ' + s.questions.length + ' Q, ' + (s.quiz || []).length + ' quiz, ' + (s.flashcards || []).length + ' cards, ' + (s.chapters || []).length + ' ch, cols=' + JSON.stringify((s.quiz||[]).every(q=>q.opts&&q.opts.length>=4&&typeof q.correct==='number')));
}
console.log('Total questions: ' + tq + ' | Total quiz items: ' + tqz + ' | Total flashcards: ' + tfc);
console.log('Diagrams: ' + DATA.diagrams.length + ' -> ' + DATA.diagrams.map(d => d.id + ':' + (d.zones||[]).length + 'z').join(', '));
console.log('Roadmap weeks: ' + DATA.roadmap.length + ' -> total days: ' + DATA.roadmap.reduce((a, w) => a + (w.days || []).length, 0));

// Validate roadmap links point to real questions
let badLinks = [];
for (const w of DATA.roadmap) {
  for (const d of (w.days || [])) {
    for (const l of (d.links || [])) {
      const sub = DATA.subjects.find(x => x.id === l.s);
      if (!sub) { badLinks.push('bad subject ' + l.s + ' (' + l.label + ')'); continue; }
      if (!sub.questions.some(q => q.id === l.q)) badLinks.push('missing q ' + l.q + ' in ' + l.s + ' (' + l.label + ')');
    }
  }
}
console.log('Roadmap link checks: ' + (badLinks.length ? 'FAILURES:\n  ' + badLinks.join('\n  ') : 'OK (all ' + DATA.roadmap.reduce((a,w)=>a+(w.days||[]).reduce((x,d)=>x+(d.links||[]).length,0),0) + ' links resolve)'));
if (badLinks.length) process.exit(1);
console.log('\nVALIDATION PASSED');
