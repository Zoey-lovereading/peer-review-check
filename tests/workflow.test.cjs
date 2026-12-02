const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const project = path.join(__dirname, '..');
const source = file => fs.readFileSync(path.join(project, file), 'utf8');

// Exercise the shipped browser scripts without a server, browser install, or package download.
class Element {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.value = '';
    this.hidden = false;
    this.disabled = false;
    this.listeners = new Map();
  }
  set textContent(text) { this.replaceChildren(String(text)); }
  get textContent() {
    return this.children.map(node => typeof node === 'string' ? node : node.textContent).join('');
  }
  append(...nodes) { this.children.push(...nodes); }
  replaceChildren(...nodes) { this.children = nodes; }
  addEventListener(type, handler) {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type).push(handler);
  }
  fire(type) {
    assert.ok(!this.disabled, `attempted to use disabled ${this.id || this.tagName}`);
    for (const fn of this.listeners.get(type) || []) fn.call(this, { target: this });
  }
  descendants(tag) {
    return this.children.filter(node => node instanceof Element).flatMap(node =>
      [...(node.tagName === tag ? [node] : []), ...node.descendants(tag)]);
  }
}

function openWorkbench(randomValue) {
  const ids = new Map();
  for (const match of source('legacy.html').matchAll(/<(\w+)\b([^<>]*\bid="([^"]+)"[^<>]*)>/g)) {
    const el = new Element(match[1]);
    el.id = match[3];
    el.hidden = /\bhidden\b/.test(match[2]);
    el.disabled = /\bdisabled\b/.test(match[2]);
    ids.set(el.id, el);
  }
  const byId = id => {
    assert.ok(ids.has(id), `missing element #${id} in shipped page`);
    return ids.get(id);
  };
  byId('version').value = 'A';
  const document = { getElementById: byId, createElement: tag => new Element(tag) };
  const context = vm.createContext({
    document, crypto: { getRandomValues: bytes => bytes.fill(randomValue) },
    confirm: () => true, console
  });
  context.window = context;
  for (const filename of ['core.js', 'app.js']) {
    vm.runInContext(source(filename), context, { filename });
  }
  return byId;
}

const finding = {
  category: 'general', location: '结果第一段', problem: '因果结论超出了设计',
  evidence: '方法报告为观察性研究。', suggestion: '按相关性表述。', status: 'verified'
};
const report = JSON.stringify([finding, { ...finding, status: 'pending' }]);

function runBlindReview(bit) {
  const el = openWorkbench(bit);
  el('example').fire('click');
  const clean = el('clean').value;
  const edited = el('variant').value;
  assert.ok(clean && edited && clean !== edited);
  assert.ok(el('key').value);
  el('start').fire('click');
  assert.ok(el('setup').hidden);
  assert.equal(el('work').hidden, false);
  const setArm = arm => {
    el('version').value = arm;
    el('version').fire('change');
  };
  const assigned = {};
  for (const arm of ['A', 'B']) {
    setArm(arm);
    const prompt = el('prompt').value;
    assigned[arm] = JSON.parse(prompt.trim().split('\n').at(-1)).manuscript;
    assert.ok([clean, edited].includes(assigned[arm]));
    assert.ok(!prompt.includes(el('key').value));
    el('report').value = 'not JSON';
    el('import').fire('click');
    assert.ok(el('reveal').disabled, 'invalid report must not count toward reveal');
    el('report').value = report;
    el('import').fire('click');
    assert.equal(el('reveal').disabled, arm === 'A');
    assert.ok(el('scores').hidden);
    assert.equal(el('findings').descendants('SELECT').length, 0);
  }
  assert.notEqual(assigned.A, assigned.B);
  // Editing the import after both arms are ready must require another valid submission.
  el('report').value = '{';
  el('report').fire('input');
  assert.ok(el('reveal').disabled);
  el('import').fire('click');
  assert.ok(el('reveal').disabled);
  el('report').value = report;
  el('import').fire('click');
  el('reveal').fire('click');
  assert.equal(el('scores').hidden, false);
  assert.ok(el('import').disabled);
  const injectedArm = assigned.A === edited ? 'A' : 'B';
  setArm(injectedArm);
  const [row, pending] = el('findings').descendants('SELECT');
  assert.ok(row, 'adjudication requires a selector on each finding');
  assert.ok(row.descendants('OPTION').some(option => option.value === 'hit:E1'));
  assert.ok(!pending.descendants('OPTION').some(option => option.value.startsWith('hit:')));
  row.value = 'hit:E1';
  row.fire('change');
  assert.match(el('scores').textContent, /已核实命中\s*1\/4/);
  setArm(injectedArm === 'A' ? 'B' : 'A');
  const controlRow = el('findings').descendants('SELECT')[0];
  assert.ok(!controlRow.descendants('OPTION').some(option => option.value.startsWith('hit:')));
  controlRow.value = 'false';
  controlRow.fire('change');
  assert.match(el('scores').textContent, /原稿误报\s*1\s*条/);
  for (const arm of ['A', 'B']) {
    setArm(arm);
    for (const select of el('findings').descendants('SELECT')) {
      if (select.value === 'unjudged') { select.value = 'other'; select.fire('change'); }
    }
  }
  assert.match(el('scores').textContent, /下一轮优先核查/);
  el('back').fire('click');
  assert.equal(el('resume').hidden, false);
  el('resume').fire('click');
  assert.equal(el('work').hidden, false);
  assert.match(el('scores').textContent, /已核实命中\s*1\/4/);
  return injectedArm;
}

test('blind both assignments, reject invalid reports, reveal, and manually score', () => {
  assert.notEqual(runBlindReview(0), runBlindReview(1));
});
