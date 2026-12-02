/* Extract the main document only. Keep all parsing on the user's device. */
async function readDocument(file) {
  if (file.size>24*1024*1024) throw Error("请使用小于 24 MB 的节选文档。");
  if (/\.(txt|md)$/i.test(file.name)) return {text:await file.text(),note:"已导入文本。"};
  if (!/\.docx$/i.test(file.name)) throw Error("支持 DOCX、UTF-8 TXT 和 Markdown。其他格式可以粘贴正文。");
  const bytes=new Uint8Array(await file.arrayBuffer()), view=new DataView(bytes.buffer);
  const u16=p=>view.getUint16(p,true), u32=p=>view.getUint32(p,true);
  let end=bytes.length-22;
  while(end>=Math.max(0,bytes.length-65557) && u32(end)!==0x06054b50) end--;
  if(end<0 || u32(end)!==0x06054b50) throw Error("无法读取 DOCX 压缩目录。");
  let pos=u32(end+16);
  for(let i=0;i<u16(end+10);i++){
    if(u32(pos)!==0x02014b50) throw Error("DOCX 目录无效。");
    const len=u16(pos+28), name=new TextDecoder().decode(bytes.subarray(pos+46,pos+46+len));
    if(name==="word/document.xml"){
      const size=u32(pos+24), start=u32(pos+42), method=u16(pos+10);
      if(size>16*1024*1024 || u32(start)!==0x04034b50 || u16(pos+8)&1) throw Error("请使用较小且未加密的 DOCX。");
      const from=start+30+u16(start+26)+u16(start+28);
      let stream=new Blob([bytes.subarray(from,from+u32(pos+20))]).stream();
      if(method===8) stream=stream.pipeThrough(new DecompressionStream("deflate-raw"));
      else if(method!==0) throw Error("不支持该 DOCX 的压缩格式。");
      const reader=stream.getReader(), chunks=[];let n=0;
      for(;;){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>size){await reader.cancel();throw Error("DOCX 长度校验失败。");}chunks.push(value);}
      const xml=new DOMParser().parseFromString(await new Blob(chunks).text(),"application/xml");
      if(xml.getElementsByTagName("parsererror").length) throw Error("DOCX 正文损坏。");
      const ns="http://schemas.openxmlformats.org/wordprocessingml/2006/main";
      const words=p=>Array.from(p.getElementsByTagNameNS(ns,"t"),t=>t.textContent).join("");
      const body=xml.getElementsByTagNameNS(ns,"body")[0];
      const parts=[];
      for(const block of body.children){
        if(block.localName==="tbl") for(const row of block.getElementsByTagNameNS(ns,"tr")){
          parts.push("| "+Array.from(row.children).filter(x=>x.localName==="tc").map(x=>words(x).replaceAll("|","\\|")).join(" | ")+" |");
        } else if(block.localName==="p") parts.push(words(block));
      }
      return {text:parts.join("\n"),note:"已提取 DOCX 正文与普通表格。请对照原稿补齐图片、公式、合并单元格和脚注。测试稿导出为文本。"};
    }
    pos+=46+len+u16(pos+30)+u16(pos+32);
  }
  throw Error("未找到 Word 正文。");
}
