const {test}=require("node:test");
const assert=require("node:assert/strict");
const b=require("../benchmark.js");
const approved=()=>b.candidates(b.example).map(e=>({...e,approved:true}));
test("four distinct supervised edits; no edit is silently confirmed",()=>{
  const drafts=b.candidates(b.example);assert.equal(drafts.length,4);
  assert.throws(()=>b.generate(b.example,drafts),/确认/);
  const key=approved(),out=b.generate(b.example,key);
  for(const e of key){assert.ok(out.includes(e.after));assert.ok(!out.includes(e.before));}
  assert.equal(b.example.includes("31%"),false);
  const missing=b.candidates("一段没有数字和公式的描述");
  assert.ok(missing.every(x=>x.before===""));assert.throws(()=>b.generate("文字",missing));
  key[1].before=key[0].before;assert.throws(()=>b.generate(b.example,key),/重叠/);
  assert.throws(()=>b.generate(b.example,[...key.slice(0,3),key[0]]),/各一条/);
});
test("two reports produce distinct solution scores for the same evidence; repeats count once",()=>{
  const key=approved(),head="已核实问题\n| 位置 | 问题 | 证据 | 修改建议 |\n|---|---|---|---|\n";
  const base="| 结果段 | 31% 与计数不符 | 12/40=30% | ";
  const high=b.grade(key,b.parse(head+base+"改为30% |\n"+base+"改为30% |"));
  const low=b.grade(key,b.parse(head+base+"请再核查。 |"));
  assert.equal(high[0].points,3);assert.equal(high[0].solution,true);
  assert.equal(low[0].points,2);assert.equal(low[0].solution,false);
  assert.ok(high.slice(1).every(g=>g.points===0));
  const pending=b.grade(key,b.parse("待核查问题\n"+head.split("\n").slice(1).join("\n")+base+"改为30% |"));
  assert.equal(pending[0].points,1);
  assert.ok(b.grade(key,b.parse("无")).every(g=>g.points===0));
});
test("reads four columns, escaped pipes, and legacy report format; rejects malformed data",()=>{
  assert.equal(b.parse("|位置|问题|证据|修改建议|\n|A|B|C\\|D|E|")[0].evidence,"C|D");
  assert.equal(b.parse('[{"location":"A","problem":"B","evidence":"C","suggestion":"D"}]')[0].fix,"D");
  assert.throws(()=>b.parse("not a report"));assert.throws(()=>b.parse("|位置|问题|证据|修改建议|\n|A|B|C|"));
});
