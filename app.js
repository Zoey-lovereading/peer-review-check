(() => {
  "use strict";
  const { categories, makePrompt, parseReport, score } = window.ReviewCore;
  const el = id => document.getElementById(id);
  const node = (tag, text) => {
    const item = document.createElement(tag);
    if (text !== undefined) item.textContent = text;
    return item;
  };
  const labels = ["A", "B"];
  let session;
  const active = () => session.arms[el("version").value];
  const notify = message => { el("notice").textContent = message; };
  const bind = (id, event, run) => el(id).addEventListener(event, async () => {
    try { await run(); } catch (error) { notify(error.message); }
  });

  const cleanExample = [
    "教学样稿｜传感器读数检查",
    "§1 方法。我们观察了两组既有设备，未随机分配。观测差异只能说明关联。",
    "§2 校准。x 为非负读数，(x+1)² = x²+2x+1。",
    "§3 结果。20 台设备中 5 台超出阈值，占 25%。",
    "§4 讨论。资料 [1] 讨论了湿度与读数的关联。",
    "附录 [1] 教学资料节选（虚构，供本练习核对）：“湿度与读数呈正相关。未测量温度，也未检验温度效应。”"
  ].join("\n");
  bind("example", "click", () => {
    if ([el("clean"), el("variant"), el("key")].some(field => field.value.trim()) &&
        !window.confirm("用教学样例替换三个输入框的内容？")) return;
    el("clean").value = cleanExample;
    el("variant").value = cleanExample
      .replace("观测差异只能说明关联", "该观察设计本身证明分组导致了读数差异")
      .replace("x²+2x+1", "x²+1").replace("25%", "40%")
      .replace("讨论了湿度与读数的关联", "证实了温度升高导致读数下降");
    el("key").value = "一般|§1|观察性分组不能单独支持因果结论\n数学|§2|展开式缺少 2x，取 x=1 两边不等\n数值|§3|5/20=25%，稿中写成 40%\n引用|§4|资料 [1] 明确说明未测温度";
    notify("样例已载入。可以编辑材料，或直接开始盲审。");
  });
  function readKey(input) {
    const aliases = {一般:"general",方法:"general",数学:"math",数值:"numeric",数字:"numeric",引用:"citation"};
    const rows = input.split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    if (!rows.length) throw new Error("请至少登记一条已知错误。");
    return rows.map((line, index) => {
      const fields = line.split(/[|｜]/).map(s => s.trim());
      const [raw, location, description] = fields;
      const category = [raw, aliases[raw]].find(k => Object.hasOwn(categories, k)) ??
        Object.keys(categories).find(k => categories[k] === raw);
      if (fields.length !== 3 || !category || !location || !description)
        throw new Error("答案第 " + (index+1) + " 行需要填写 类别|位置|错误描述。类别可用 一般、数学、数值、引用。");
      return {id:"E"+(index+1), category, location, description};
    });
  }
  bind("start", "click", () => {
    const clean = el("clean").value.trim(), variant = el("variant").value.trim();
    if (!clean || !variant || clean === variant) throw new Error("请提供有差异的原稿和注错稿。");
    const key = readKey(el("key").value);
    if (session && !window.confirm("开始新一轮会清除当前报告和裁决。继续？")) return;
    const injected = (crypto.getRandomValues(new Uint8Array(1))[0] & 1) ? "A" : "B";
    const arms = Object.fromEntries(labels.map(label => [label, {
      text:label === injected ? variant : clean, raw:"", draft:"", rows:null, decisions:[]
    }]));
    session = {injected, key, arms, revealed:false, config:el("runConfig").value.trim(), startedAt:new Date().toISOString()};
    el("resume").hidden = false;
    el("version").value = "A";
    el("setup").hidden = true; el("work").hidden = false;
    renderArm(); notify("已随机分配 A/B。每版使用独立的新对话，固定模型与工具设置。");
  });
  bind("back", "click", () => {
    el("setup").hidden = false; el("work").hidden = true;
    notify("已返回材料设置。新一轮开始前，当前结果仍保留。");
  });
  bind("resume", "click", () => {
    if (!session) return;
    el("setup").hidden = true; el("work").hidden = false;
    renderArm(); notify("已恢复当前盲测。材料区的编辑仅在开始新一轮时采用。");
  });
  bind("version", "change", renderArm);
  bind("report", "input", () => {
    active().draft = el("report").value;
    refreshControls();
  });
  function renderArm() {
    const arm = active();
    el("prompt").value = makePrompt(arm.text);
    el("report").value = arm.draft;
    el("report").readOnly = session.revealed;
    refreshControls(); renderFindings(); renderScores();
  }
  function refreshControls() {
    const complete = labels.every(k => session.arms[k].rows !== null && session.arms[k].draft === session.arms[k].raw);
    el("import").disabled = session.revealed;
    el("reveal").disabled = session.revealed || !complete;
    el("reportExport").disabled = !session.revealed;
  }
  bind("import", "click", () => {
    if (session.revealed) return;
    const arm = active();
    const raw = el("report").value;
    arm.draft = raw; refreshControls();
    const rows = parseReport(raw);
    arm.raw = raw; arm.rows = rows;
    arm.decisions = rows.map(() => ({verdict:"unjudged"}));
    renderArm(); notify(el("version").value + " 版已导入 " + rows.length + " 条意见。");
  });
  bind("reveal", "click", () => {
    if (el("reveal").disabled || !session) return;
    session.revealed = true; renderArm(); notify("两份报告已锁定。逐条核查证据后，给两版意见分别裁决。");
  });
  function option(value, label) {
    const item = node("option", label); item.value = value; return item;
  }
  function renderFindings() {
    const host = el("findings"), arm = active(), label = el("version").value;
    host.replaceChildren();
    if (!arm.rows?.length) {
      host.append(node("p", arm.rows === null ? "当前版本尚未导入报告。" : "已导入空报告（0 条意见）。"));
      return;
    }
    arm.rows.forEach((row, i) => {
      const card = node("article");
      card.append(node("h3", (i+1) + ". " + categories[row.category] + " · " + row.location));
      for (const [key, name] of [["problem","问题"],["evidence","证据"],["suggestion","修改建议"]]) {
        const p = node("p"); p.append(node("strong",name + "　"), node("span",row[key])); card.append(p);
      }
      card.append(node("p",row.status === "verified" ? "模型自报已核验" : "模型标记待核验"));
      if (session.revealed) {
        const field = node("label","人工裁决　"), select = node("select");
        select.append(option("unjudged","待人工核查"));
        if (label === session.injected && row.status === "verified") {
          for (const target of session.key) select.append(option("hit:"+target.id,
            target.id + " · " + categories[target.category] + " · " + target.location + " · " + target.description));
        }
        select.append(option("false","误报（人工核实后不成立）"), option("other","其他（原有真问题、建议或待核验）"));
        const current = arm.decisions[i];
        select.value = current.verdict === "hit" ? "hit:"+current.targetId : current.verdict;
        select.addEventListener("change", () => {
          arm.decisions[i] = select.value.startsWith("hit:") ?
            {verdict:"hit", targetId:select.value.slice(4)} : {verdict:select.value};
          renderScores();
        });
        field.append(select); card.append(field);
      }
      host.append(card);
    });
  }
  function summary() {
    const clean = session.injected === "A" ? "B" : "A";
    return {clean, injected:score(session.key, session.arms[session.injected].decisions),
      control:score([],session.arms[clean].decisions)};
  }
  function renderScores() {
    const host = el("scores"); host.hidden = !session.revealed;
    host.replaceChildren(); if (!session.revealed) return;
    const {clean, injected, control} = summary();
    host.append(node("h3","注错稿 " + session.injected + "　·　原稿 " + clean),
      node("p","已核实命中 " + injected.detected + "/" + injected.total +
        "　·　原稿误报 " + control.falseCount + " 条　·　两版待裁决 " + (injected.unjudgedCount+control.unjudgedCount) + " 条"));
    const list = node("ul");
    for (const [category, entry] of Object.entries(injected.byCategory))
      list.append(node("li", categories[category] + "　" + (entry.total ? entry.detected+"/"+entry.total : "本轮未设置")));
    host.append(list);
    const matched = new Set(session.arms[session.injected].decisions.filter(d=>d.verdict==="hit").map(d=>d.targetId));
    const targets = node("ul");
    for (const t of session.key) targets.append(node("li",(matched.has(t.id)?"已命中　":"未匹配　")+t.id+" · "+t.location+" · "+t.description));
    host.append(node("h3","答案核对"), targets);
    const guidance = {
      general:"列出结论、研究设计与对应结果。记录哪一句结论超出了设计能够支持的范围。",
      math:"写明假设和符号，定位第一个不成立的推导步骤，或给出满足假设的反例。",
      numeric:"对齐指标、单位、分母和分析人群，列出原值、复算值及可接受的舍入误差。",
      citation:"打开对应原文，对照被引论断和具体段落。取不到充分证据时标记待核验。"
    };
    if (!injected.unjudgedCount && !control.unjudgedCount) {
      const suggestions = node("ul");
      for (const [cat, entry] of Object.entries(injected.byCategory)) {
        const spurious = labels.reduce((count, k) => count + session.arms[k].rows.filter(
          (row, index) => row.category===cat && session.arms[k].decisions[index].verdict==="false"
        ).length, 0);
        if (entry.detected < entry.total || spurious)
          suggestions.append(node("li",categories[cat]+"（未命中 "+(entry.total-entry.detected)+"，两版误报 "+spurious+"）　"+guidance[cat]));
      }
      if (suggestions.children.length) host.append(node("h3","下一轮优先核查"), suggestions);
    }
  }
  function download(filename, body, mime) {
    const url = URL.createObjectURL(new Blob([body], {type:mime}));
    const a = node("a"); a.href = url; a.download = filename;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  bind("copy","click",async () => {
    try { await navigator.clipboard.writeText(el("prompt").value); notify("当前版本的盲审任务已复制。"); }
    catch { el("prompt").focus(); el("prompt").select(); notify("任务已选中，请按 Ctrl+C 或使用下载按钮。"); }
  });
  bind("download","click", () => download("review-"+el("version").value+".txt", el("prompt").value, "text/plain;charset=utf-8"));
  bind("reportExport","click", () => {
    if (!session.revealed) return;
    const arms = Object.fromEntries(labels.map(k=>[k,{findings:session.arms[k].rows,decisions:session.arms[k].decisions}]));
    download("review-results.json",JSON.stringify({schemaVersion:1,startedAt:session.startedAt,modelConfiguration:session.config,injected:session.injected, key:session.key, arms, metrics:summary()},null,2),"application/json");
    notify("结果已导出，包含答案及审稿证据摘录。");
  });
})();
