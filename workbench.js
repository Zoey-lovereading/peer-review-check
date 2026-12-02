(() => {
  "use strict";
  const B=window.Benchmark, $=id=>document.getElementById(id);
  const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
  let edits=[], testText="", reports=[];
  const tell=msg=>{$("notice").textContent=msg;};
  const on=(id,event,fn)=>$(id).addEventListener(event,async()=>{try{await fn();}catch(e){tell(e.message);}});
  const download=(name,text,type)=>{
    const a=node("a");const url=URL.createObjectURL(new Blob([text],{type}));a.href=url;a.download=name;
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  const prefix = "review-record:";
  let recordId = "", revision = "", unsaved = false;
  const title = () => $("title").value.trim() || $("source").value.trim().split("\n")[0].slice(0,32);
  const label = () => title()+" · "+recordId;
  const snapshot = () => ({
    format:"review-benchmark-2", id:recordId, title:title(), source:$("source").value,
    testText, edits, reports, revision, updated:Date.now()
  });
  function listRecords(){
    const picker=$("history");
    picker.replaceChildren(new Option("选择记录以继续审核或评分",""));
    const saved=[];
    for(const key of Object.keys(localStorage).filter(k=>k.startsWith(prefix))){
      try {
        const item=JSON.parse(localStorage.getItem(key));
        if(prefix+item.id===key) saved.push(item);
      } catch { /* A damaged record must not hide the rest. */ }
    }
    for(const item of saved.sort((a,b)=>b.updated-a.updated)){
      const state=item.testText?"可评分":"草稿";
      picker.add(new Option(item.title+" · "+item.id+" · "+state,item.id));
    }
    picker.value=recordId;
  }
  function saveRecord(){
    if(!edits.length)return;
    if(!recordId) recordId=crypto.randomUUID().slice(0,13);
    $("export").hidden=false;
    $("matchLabel").textContent="我确认这份报告对应测试稿「"+label()+"」";
    try {
      const key=prefix+recordId, previous=JSON.parse(localStorage.getItem(key));
      if((previous?.revision || "")!==revision) throw Error("记录已在其他页面更新或删除");
      const entry=snapshot();
      entry.revision=crypto.randomUUID();
      localStorage.setItem(key,JSON.stringify(entry));
      revision=entry.revision;
      unsaved=false;
      $("removeRecord").hidden=false;
      $("saved").textContent="已保存 · "+label()+" · "+(testText?"可评分":edits.filter(e=>e.approved).length+"/4 已审核");
      const picker=$("history");
      const option=Array.from(picker.options).find(o=>o.value===recordId) || new Option("",recordId);
      option.textContent=label()+" · "+(testText?"可评分":"草稿");
      picker.insertBefore(option,picker.options[1] || null);
      picker.value=recordId;
    } catch(e){
      unsaved=true;
      $("saved").textContent="自动保存失败，请导出评测备份。"+e.message;
      tell($("saved").textContent);
    }
  }
  try {listRecords();} catch { $("saved").textContent="本机存储不可用，请导出评测备份。"; }
  window.addEventListener("storage",e=>{if(!e.key || e.key.startsWith(prefix))listRecords();});
  on("title","input",saveRecord);
  function clearProposals(){
    if(recordId){
      recordId=revision="";unsaved=false;$("history").value="";
      $("export").hidden=$("removeRecord").hidden=true;
      $("saved").textContent="原稿已更改。再次提出改动将创建新记录。";
    }
    edits=[];$("edits").replaceChildren();$("approveBar").hidden=true;}
  on("source","input",clearProposals);
  on("demo","click",()=>{
    if($("source").value && !confirm("使用教学示例替换当前原稿和改动草案？"))return;
    clearProposals();$("source").value=B.example;$("importNote").textContent="虚构教学样稿";tell("示例已就绪，点击「提出四类改动」。");
  });
  on("file","change",async()=>{
    const file=$("file").files[0];if(!file)return;
    const doc=await readDocument(file);
    if(testText || !$("file").files.length || $("file").files[0]!==file)return;
    if(!doc.text.trim())throw Error("文档没有可提取的正文，请粘贴节选。");
    if($("source").value && !confirm("使用导入文档替换当前原稿及候选改动？"))return;
    clearProposals();$("source").value=doc.text;$("importNote").textContent=doc.note;tell("已读取 "+file.name+"，请核对正文。");
  });
  on("propose","click",()=>{
    if(!$("source").value.trim())throw Error("请导入文档或粘贴原稿。");
    if(edits.length && !confirm("重新生成将替换本轮候选改动，继续？"))return;
    clearProposals();
    edits=B.candidates($("source").value);showEdits();$("approveBar").hidden=false;
    tell("已自动提议 "+edits.filter(e=>e.before).length+"/4 项。可修改原文选段、替换内容和判定依据后逐条勾选。");saveRecord();
  });
  function showEdits(){
    const host=$("edits");host.replaceChildren();
    for(const edit of edits){
      const card=node("article");card.className="card";
      card.append(node("h3",B.types[edit.id]));
      const box=node("input");box.type="checkbox";box.checked=edit.approved;box.disabled=!!testText;
      box.addEventListener("change",()=>{edit.approved=box.checked;saveRecord();});
      for(const [field,title] of [["location","位置"],["before","原文（须唯一）"],["after","拟替换为"],["reason","正确答案及核验依据"]]){
        const label=node("label",title);label.className="field";
        const input=node(field==="location"?"input":"textarea");input.value=edit[field];input.readOnly=!!testText;
        input.addEventListener("input",()=>{edit[field]=input.value;edit.approved=false;box.checked=false;saveRecord();});
        label.append(input);card.append(label);
      }
      const confirmLabel=node("label");confirmLabel.className="inline";confirmLabel.append(box,node("span","已核对原文、替换内容和答案"));card.append(confirmLabel);host.append(card);
    }
  }
  function lock(){
    $("source").readOnly=true;for(const id of ["file","demo","propose"])$(id).disabled=true;
    $("approveBar").hidden=true;$("output").hidden=false;$("reportForm").disabled=false;$("export").hidden=false;
    $("testText").textContent=testText;$("payload").value=B.prompt+"\n"+testText;
    $("targets").replaceChildren(...edits.map(e=>node("p",B.types[e.id]+" · "+e.location+"　"+e.before+" → "+e.after+"　"+e.reason)));
    showEdits();scores();$("hint").textContent="输入一个模型名称及其四列报告，点击评分。继续添加下一个模型即可横向比较。";
  }
  on("generate","click",()=>{testText=B.generate($("source").value,edits);lock();tell("测试稿已生成。本轮所有模型将使用同一份测试稿。");saveRecord();});
  $("template").value = B.prompt + "\n在这里粘贴其中一版正文，保留原有段落、图表和公式编号。";
  async function copyReview(field, message) {
    try {
      await navigator.clipboard.writeText(field.value);
    } catch {
      if (field.id === "template") $("templatePreview").open = true;
      field.hidden = false;
      field.focus();
      field.select();
      tell("已选中全文，按 Ctrl+C 即可复制。");
      if (!document.execCommand?.("copy")) return;
    }
    tell(message);
  }
  on("copyTemplate", "click", () => copyReview($("template"), "已复制盲审指令，可在【待审稿件】下粘贴正文。"));
  on("copyPrompt", "click", () => copyReview($("payload"), "已复制盲审指令和匿名测试稿。"));
  on("saveText","click",()=>download("待审稿件.txt",testText,"text/plain;charset=utf-8"));
  function canLeave(){
    return !(unsaved || $("model").value || $("report").value || $("reportFile").value || (!edits.length && $("source").value)) ||
      confirm("当前有尚未保存的内容，仍要切换评测吗？");
  }
  on("reset","click",()=>{if(canLeave())location.reload();});
  on("removeRecord","click",()=>{
    if(!confirm("永久删除本机记录「"+label()+"」及其报告？请先导出需要的备份。"))return;
    if(JSON.parse(localStorage.getItem(prefix+recordId))?.revision!==revision)throw Error("记录已变更，请重新调回。");
    localStorage.removeItem(prefix+recordId);
    location.reload();
  });
  for(const id of ["report","model"])on(id,"input",()=>{$("matched").checked=false;});
  on("reportFile","change",async()=>{
    $("matched").checked=false;
    const f=$("reportFile").files[0];
    if(!f)return;
    $("report").value="";
    const d=await readDocument(f);
    if($("reportFile").files[0]===f){$("report").value=d.text;$("matched").checked=false;}
  });
  on("add","click",()=>{
    const name=$("model").value.trim(),raw=$("report").value.trim();
    if(!testText || !name)throw Error("请先生成测试稿并填写模型名称。");
    if(reports.some(r=>r.name===name))throw Error("该名称已使用。重复测试请注明轮次。");
    if(!$("matched").checked || B.generate($("source").value,edits)!==testText)
      throw Error("请核对四处改动，并确认报告对应当前测试稿。");
    const rows=B.parse(raw);
    $("matched").checked=false;
    reports.push({recordId,name,raw,rows,grades:B.grade(edits,rows)});
    $("model").value="";$("report").value="";$("reportFile").value="";scores();tell(name+" 已评分，可展开查看依据或调整初评。");saveRecord();
  });
  function scores(){
    const area=$("matrix"),details=$("details");area.hidden=!reports.length;area.replaceChildren();details.replaceChildren();
    if(!reports.length)return;
    area.append(node("h3","模型 × 错误类型"),node("p","每类 0–3 分。正确定位计 1 分，有可核对的依据加 1 分，有可用的修改建议加 1 分。✓ 表示该类修正建议得分。"));
    const table=node("table"),head=node("tr");
    for(const x of ["模型",...edits.map(e=>B.types[e.id]),"总分"])head.append(node("th",x));
    table.append(head);
    for(const rep of reports){
      const tr=node("tr");tr.append(node("th",rep.name));
      for(const g of rep.grades)tr.append(node("td",g.points+(g.solution?" ✓":"")));
      tr.append(node("td",rep.grades.reduce((a,g)=>a+g.points,0)+" / 12"));table.append(tr);
    }
    area.append(table,node("small","初评按位置、错误片段和答案关键词匹配。对于同义改写、有效替代解法或否定表述，可对照报告调整。"));
    for(const rep of reports){
      const panel=node("details");panel.className="card";panel.append(node("summary",rep.name+" · 查看证据与调整评分"));
      rep.grades.forEach((g,i)=>{
        const target=edits[i],card=node("div");card.className="scoreline";
        card.append(node("strong",B.types[target.id]+"　"+(g.manual?"人工复核":"自动初评")),node("p","答案依据　"+target.reason),node("p","应恢复　"+target.before));
        const sel=node("select");sel.setAttribute("aria-label",B.types[target.id]+" 对应报告意见");
        const no=node("option","未匹配");no.value="-1";sel.append(no);
        for(const [idx,r] of rep.rows.entries()){const o=node("option","#"+(idx+1)+" "+r.loc+" · "+r.issue);o.value=idx;sel.append(o);}
        sel.value=g.row;
        const proof=node("input"),fix=node("input");proof.type=fix.type="checkbox";proof.checked=g.evidence;fix.checked=g.solution;
        const quote=node("p"),status=node("p");
        const display=()=>{const r=rep.rows[g.row];quote.textContent=r?(r.pending?"待核查":"报告意见")+" #"+(g.row+1)+"　"+r.issue+"　证据："+r.evidence+"　修改建议："+r.fix:"尚无匹配的报告意见。";
          proof.disabled=fix.disabled=!r;status.textContent=g.why;};
        const accept=()=>{g.row=Number(sel.value);g.manual=true;g.evidence=g.row>=0&&proof.checked;g.solution=g.row>=0&&fix.checked;
          g.points=g.row<0?0:1+Number(g.evidence)+Number(g.solution);g.why="人工核对所选报告意见";scores();const pos=reports.indexOf(rep);details.children[pos].open=true;saveRecord();};
        sel.onchange=()=>{proof.checked=fix.checked=false;accept();};proof.onchange=fix.onchange=accept;
        card.append(sel,quote);
        for(const [input,label] of [[proof,"证据有效　"],[fix,"修正建议有效"]]){const l=node("label");l.append(input,node("span",label));card.append(l);}
        display();card.append(status);panel.append(card);
      });
      details.append(panel);
    }
  }
  on("export","click",()=>download("审稿评测项目-"+recordId+".json",JSON.stringify({...snapshot(),
    comparison:reports.map(r=>({model:r.name,total:r.grades.reduce((sum,g)=>sum+g.points,0),maximum:12,
      categories:Object.fromEntries(edits.map((e,i)=>[e.id,r.grades[i]]))}))},null,2),"application/json"));
  function restoreRecord(s,local){
      if(s.format!=="review-benchmark-2" || !Array.isArray(s.reports) ||
         typeof s.source!=="string" || !s.source.trim() || !Array.isArray(s.edits) ||
         s.edits.length!==4 || B.ids.some(id=>s.edits.filter(e=>e.id===id).length!==1) ||
         s.edits.some(e=>typeof e.approved!=="boolean" ||
           [e.location,e.before,e.after,e.reason].some(v=>typeof v!=="string")) ||
         (s.testText==="" ? s.reports.length>0 : B.generate(s.source,s.edits)!==s.testText))
        throw Error("四类改动与测试稿不匹配，无法载入。");
      if(s.id && !/^[a-f0-9]{8}-[a-f0-9]{4}$/.test(s.id))throw Error("记录编号无效。");
      let id=s.id || crypto.randomUUID().slice(0,13);
      if(!local && Array.from($("history").options).some(o=>o.value===id)){
        id=crypto.randomUUID().slice(0,13);
      }
      const loaded=s.reports.map(r=>{
        if(typeof r.name!=="string"||!r.name.trim())throw Error("无模型名");
        const rows=B.parse(r.raw),grades=B.grade(s.edits,rows);
        if(!Array.isArray(r.grades)||r.grades.length!==4)throw Error("成绩不完整");
        r.grades.forEach((g,i)=>{if(g.manual){
          if(!Number.isInteger(g.row)||g.row < -1||g.row>=rows.length)throw Error("无效报告行");
          const evidence=g.row>=0&&g.evidence===true,solution=g.row>=0&&g.solution===true;
          grades[i]={row:g.row,manual:true,evidence,solution,why:"人工核对所选报告意见",points:g.row<0?0:1+Number(evidence)+Number(solution)};
        }});
        if(r.recordId!==s.id)throw Error("报告与评测编号不匹配。");
        return {recordId:id,name:r.name,raw:r.raw,rows,grades};
      });
      if(!canLeave())return;
      for(const field of ["file","report","reportFile","model","payload","restore"])$(field).value="";
      $("matched").checked=false;$("payload").hidden=true;$("importNote").textContent="";
      recordId=id;revision=local?s.revision:"";
      $("title").value=(s.title||"")+(s.id && s.id!==id?"（备份副本）":"");
      $("source").value=s.source;edits=s.edits;testText=s.testText;reports=loaded;
      if(testText)lock();
      else {
        $("source").readOnly=false;
        for(const field of ["file","demo","propose"])$(field).disabled=false;
        $("approveBar").hidden=false;$("output").hidden=true;$("reportForm").disabled=true;
        $("targets").replaceChildren();$("hint").textContent="请先完成四项审核并生成测试稿。";
        showEdits();scores();
      }
      tell("已调回「"+label()+"」"+(testText?"及 "+reports.length+" 份报告。":"，可继续审核。"));
      if(local){
        unsaved=false;
        $("export").hidden=$("removeRecord").hidden=false;
        $("saved").textContent="已调回 · "+label();
        $("matchLabel").textContent="我确认这份报告对应测试稿「"+label()+"」";
      }else saveRecord();
  }
  on("history","change",()=>{
    const id=$("history").value;
    try {
      if(!id)return;
      const s=JSON.parse(localStorage.getItem(prefix+id));
      if(s?.id!==id)throw Error("记录编号不匹配或记录已删除。");
      restoreRecord(s,true);
    } finally { $("history").value=recordId; }
  });
  on("restore","change",async()=>{
    const file=$("restore").files[0];if(!file)return;
    try{
      const s=JSON.parse(await file.text());
      if($("restore").files[0]===file)restoreRecord(s,false);
    }finally{if($("restore").files[0]===file)$("restore").value="";}
  });
})();
