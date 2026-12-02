(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.Benchmark = api;
})(globalThis, () => {
  "use strict";
  const types = {numeric:"数字 / 单位",citation:"引用",math:"公式 / 统计",general:"逻辑推断"};
  const ids = Object.keys(types);
  const norm = s => String(s || "").normalize("NFKC").toLowerCase().replace(/\s+/g,"");
  const example = [
    "学习任务与完成率",
    "方法　我们观察既有分组，未随机分配学习任务。",
    "结果　40 人中有 12 人完成全部任务，占 30%。",
    "计算　对任意实数 x，(x+1)² = x²+2x+1。",
    "文献　文献 [1] 讨论了练习频次与完成率之间的关系。",
    "讨论　练习频次与完成率相关，仍需实验检验。",
    "参考文献　[1] 教学资料（虚构）。摘录：“本观察研究记录了练习频次及完成率，未检验因果效应。”"
  ].join("\n");
  function candidates(text) {
    const paragraphs = text.split(/\r?\n/).map(p=>p.trim()).filter(Boolean);
    const fragments=paragraphs.flatMap((p,index)=>(p.match(/[^。！？]+[。！？]?/g)||[p]).map(x=>({line:x.trim(),i:index})));
    const used = new Set();
    let absent = 1;
    while (text.includes(String(absent))) absent++;
    const rules = {
      numeric: [/(?<![\d.])(\d+(?:\.\d+)?)(\s*(?:[%％]|mg\b|kg\b|mm\b|cm\b|mL\b|μg\b|毫克|千克|毫米|厘米|毫升))/, m => String(Number(m[1])+(Number(m[1])>=99?-1:1))+m[2], "核对同一分母、单位及原始计数后，恢复原值。"],
      citation: [/\[\d+\]|［\d+］/, () => "["+absent+"]", "引用指向文末无法对应的条目。请核对文献表，恢复原始编号。"],
      math: [/(?:[A-Za-z0-9)²³]\s*)(=)(?!=)\s*(?=[\w(+-])|\b[pP]\s*([<>≤≥])\s*0?\.\d+/, m=>m[1]?m[0].replace("=","≠"):m[0].replace(m[2],({"<":"≥",">":"≤","≤":">","≥":"<"})[m[2]]), "以原文定义、推导或统计结果核对关系符号。"],
      general: [/呈(?:正|负)?相关|存在关联|相关(?!性)|associated with|correlated with/i, m=>/[a-z]/i.test(m[0])?"causally determined by":"存在已证实的因果关系", "用研究设计核实因果依据；若仅有观察证据，应恢复关联性表述。"]
    };
    const result = [];
    // Prefer distinct paragraphs; refuse to invent a location when evidence is absent.
    for (const id of ids) {
      const [pattern, alter, why] = rules[id];
      let candidate;
      for (const {i,line} of fragments) {
        if (used.has(line) || /^(?:参考文献|附录|References\b)/i.test(paragraphs[i]) ||
          (id==="citation" && /^\s*[\[［]\d+[\]］]/.test(line))) continue;
        const m = line.match(pattern);
        if (!m || text.indexOf(line)!==text.lastIndexOf(line)) continue;
        const after = line.slice(0,m.index)+alter(m)+line.slice(m.index+m[0].length);
        candidate = {id, location:"第 "+(i+1)+" 段", before:line, after, reason:why, approved:false};
        used.add(line); break;
      }
      result.push(candidate || {id, location:"",before:"",after:"",reason:"",approved:false});
    }
    return result;
  }
  function generate(text, edits) {
    if (!text.trim() || edits.length!==4 || ids.some(id=>edits.filter(e=>e.id===id).length!==1)) throw Error("需要四类各一条改动。");
    const ranges=edits.map(e=>{
      if (!e.approved || ![e.location,e.before,e.after,e.reason].every(v=>typeof v==="string" && v.trim()) || e.before===e.after)
        throw Error(types[e.id]+"需要填写完整、实际修改并确认。");
      const i=text.indexOf(e.before);
      if(i<0 || i!==text.lastIndexOf(e.before)) throw Error(types[e.id]+"的原文须在文档中精确且唯一出现，可多选几个字。");
      return {i,end:i+e.before.length,after:e.after};
    }).sort((a,b)=>b.i-a.i);
    let out=text, bound=text.length;
    for(const r of ranges){if(r.end>bound) throw Error("两处改动重叠，请选用不同原文片段。");out=out.slice(0,r.i)+r.after+out.slice(r.end);bound=r.i;}
    return out;
  }
  const prompt = `请以同行评审员的身份独立审查以下论文节选。请根据实际证据提出意见，允许没有发现问题。

请检查以下方面：
1. 数字与单位。核对正文和图表中的数值、分母、单位及换算。发现差异时，先确认比较的是同一指标和样本范围，并考虑四舍五入。
2. 引用。核对被引文献是否支持作者的具体论断。判断时给出被引原文的位置和相关内容。若无法取得足以判断的原文，请注明需要核对什么。
3. 公式或统计。核对符号、公式推导及统计方法与研究设计是否匹配。发现疑点时，指出具体错误步骤，给出反例、复算结果或与方法假设冲突的设计细节。
4. 逻辑推断。对照作者的结论与实际方法、结果，指出哪一句推断超出了证据，以及现有证据最多能支持什么结论。

请将意见分为“已核实问题”和“待核查问题”两组。每组均使用以下四列，每行只写一个问题：

| 位置 | 问题 | 证据 | 修改建议 |

判定规则：
- “已核实”需要同时满足两项条件：能定位到原文，且有足以判定问题成立的证据。位置可用页码、段落、表格行列、公式编号或可搜索的原句。
- 证据要让另一位读者可以核查。例如，数值问题列出原值和算式；引用问题对照稿件论断与被引原文；逻辑问题并列原结论和实际结果。
- 有具体疑点但缺少定位、数据、推导条件或被引原文时，列入“待核查问题”。在“修改建议”栏写明需要补看哪项材料，以及如何验证。
- 只报告实际完成的检索或复算。同一问题只列一次。节选中没有报告的步骤，不据此推断作者没有实施。
- 某组没有问题时写“无”。

【待审稿件】`;
  function parse(input) {
    const cleaned=input.trim();
    if(cleaned.startsWith("[") || /^(\x60){3}json/.test(cleaned)){
      const data=JSON.parse(cleaned.replace(/^(\x60){3}json\s*/,"").replace(/\s*(\x60){3}$/,""));
      if(!Array.isArray(data))throw Error("JSON 报告应为数组。");
      return data.map((r,i)=>{
        if(!["location","problem","evidence","suggestion"].every(k=>typeof r?.[k]==="string" && r[k].trim()))throw Error("第 "+(i+1)+" 条缺少位置、问题、证据或建议。");
        return {loc:r.location,issue:r.problem,evidence:r.evidence,fix:r.suggestion,pending:r.status==="pending"};
      });
    }
    let pending=false, header=false; const rows=[];
    for(const line of input.split(/\r?\n/)){
      if(!line.includes("|")){
        if(line.includes("待核查")||line.includes("待核验")) pending=true;
        else if(line.includes("已核实")||line.includes("已验证")) pending=false;
        header=false;continue;
      }
      const cells=line.trim().replace(/^\|/,"").replace(/\|$/,"").split(/(?<!\\)\|/).map(s=>s.trim().replace(/\\\|/g,"|"));
      if(cells.length===4 && cells.every((x,i)=>x.replace(/[*\s]/g,"")===["位置","问题","证据","修改建议"][i])){header=true;continue;}
      if(!header || cells.every(x=>/^:?-+:?$/.test(x))) continue;
      if(cells.length!==4 || cells.some(v=>!v))throw Error("报告表格需四列且每列有内容。可用“无”说明缺少的依据。");
      rows.push({loc:cells[0],issue:cells[1],evidence:cells[2],fix:cells[3],pending});
    }
    if(!rows.length && !/^(?:无|无意见|未发现问题|未发现具有充分证据的明确错误)[。.!！]?$/.test(input.trim()) && !input.trim().match(/^(?:[#*\s]*(?:已核实问题|待核查问题)[*：:\s]*无[。.\s]*)+$/))
      throw Error("未读到四列表格。请粘贴上方指令生成的 Markdown 表格；确实无意见时填“无”。");
    return rows;
  }
  function delta(a,b) {
    let i=0,j=0;while(i<a.length&&i<b.length&&a[i]===b[i]) i++;
    while(j<a.length-i&&j<b.length-i&&a[a.length-1-j]===b[b.length-1-j]) j++;
    return [a.slice(i,a.length-j),b.slice(i,b.length-j)];
  }
  function grade(targets,rows){
    return targets.map(t=>{
      const [right,wrong]=delta(t.before,t.after);
      const at=(()=>{let k=0;while(k<t.before.length&&k<t.after.length&&t.before[k]===t.after[k])k++;return k;})();
      const window=(s,width)=>s.slice(Math.max(0,at-width),Math.min(s.length,at+width+1));
      const includes=(s,v)=>!!norm(v)&&norm(s).includes(norm(v));
      const numAt=s=>[...s.matchAll(/\d+(?:\.\d+)?[%％]?/g)].find(m=>m.index<=at && at<m.index+m[0].length)?.[0];
      const val=t.id==="numeric"||t.id==="citation"?numAt(t.before):null;
      const hasValue=(s,v)=>!!v && (s.match(/\d+(?:\.\d+)?[%％]?/g)||[]).some(x=>norm(x)===norm(v));
      let best={points:0,row:-1,evidence:false,solution:false,why:"未匹配到具体意见",manual:false};
      for(const [i,r] of rows.entries()){
        const about=r.issue+" "+r.evidence;
        const section=t.after.trim().match(/^(结果|方法|讨论|计算|文献|图\s*\d+|表\s*\d+|§\s*\d+)(?=[　\s：:。])/);
        const marker=v=>t.id==="citation"&&v&&new RegExp("[\\[［]\\s*"+v+"\\s*[\\]］]").test(about);
        const localized=includes(r.loc,t.location)||includes(r.loc,window(t.after,7))||includes(about,window(t.after,7))||marker(numAt(t.after))||
          (section && includes(r.loc,section[1]));
        const changed=includes(about,t.after)||includes(about,window(t.after,4))||
          (val?hasValue(about,numAt(t.after)):wrong && includes(about,wrong)) ||
          (t.id==="general" && /因果|causal/i.test(wrong) && /因果|causal/i.test(about));
        if(!localized || !changed)continue;
        const domainEvidence=({numeric:/\d\s*[/÷×*+=-]\s*\d|分母|换算|单元格/,citation:/文献表|原文|条目|来源|编号/,general:/未随机|观察|混杂|对照|实验设计/,math:/代入|反例|推导|展开|假设|两边|等式/})[t.id].test(r.evidence);
        const proven=!r.pending && !/^(无|待核[查验]|不详|—|-)$/u.test(r.evidence.trim()) &&
          (includes(r.evidence,t.reason)||domainEvidence && (includes(r.evidence,window(t.before,5))||hasValue(r.evidence,val)||t.id==="general"||t.id==="math"||
            (t.id==="citation"&&/找不到|没有|不存在|无对应|缺少/.test(r.evidence)&&hasValue(r.evidence,numAt(t.after)))));
        const fixed=includes(r.fix,t.before)||includes(r.fix,window(t.before,5))||hasValue(r.fix,val)||
          (right.length>=2&&includes(r.fix,right)) || (t.id==="math" && right==="=" && /等号|改为\s*=/.test(r.fix)) ||
          (t.id==="general"&&/相关|关联/.test(right)&&/相关|关联/.test(r.fix));
        const solution=!r.pending && !!fixed;
        const points=1+Number(proven)+Number(solution);
        if(points>best.points) best={points,row:i,evidence:proven,solution,why:"匹配位置及错误片段"+(proven?"、证据":"")+(solution?"、修正建议":""),manual:false};
      }
      return best;
    });
  }
  return {types,ids,example,candidates,generate,prompt,parse,grade};
});
