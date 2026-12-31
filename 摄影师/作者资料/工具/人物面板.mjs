// 面板图片只保存在当前浏览器，按扮演者和造型区分，不进聊天与提示词。
export function localPortrait(key, file) {
  return new Promise((resolve,reject) => {
    const req = indexedDB.open('yggdrasill.photographer.portraits',1);
    req.onupgradeneeded = () => req.result.createObjectStore('photos');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result, tx = db.transaction('photos',file === undefined ? 'readonly' : 'readwrite');
      const store = tx.objectStore('photos');
      const op = file === undefined ? store.get(key) : file === null ? store.delete(key) : store.put(file,key);
      tx.oncomplete = () => {db.close(); resolve(file === undefined ? op.result : file);};
      tx.onabort = () => {db.close(); reject(tx.error);};
    };
  });
}
// 原版按本人存 data URL。只读同源旧图库，不升级数据库，也不覆盖旧照片。
async function previousPortrait(name) {
  if (!name || !globalThis.indexedDB) return null;
  if (indexedDB.databases && !(await indexedDB.databases()).some(db=>db.name==='PhotographerHypnoDB')) return null;
  return new Promise(resolve=>{
    const req=indexedDB.open('PhotographerHypnoDB');
    req.onupgradeneeded=()=>req.transaction.abort();
    req.onerror=req.onblocked=()=>resolve(null);
    req.onsuccess=()=>{
      const db=req.result;
      if (!db.objectStoreNames.contains('coserPicStore')) {db.close();resolve(null);return;}
      const op=db.transaction('coserPicStore').objectStore('coserPicStore').get(name);
      op.onsuccess=()=>resolve(typeof op.result==='string' && /^data:image\/(webp|png|jpeg);base64,/i.test(op.result)?op.result:null);
      op.onerror=()=>resolve(null);
      db.close();
    };
  });
}
export async function readPortrait(info) {
  const file=await localPortrait(info.key);
  if (file instanceof Blob) return file;
  return previousPortrait(info.name).catch(()=>null);
}
export function portraitUrl(data) {
  return typeof data==='string'? data : URL.createObjectURL(data);
}
export function updateFloors(doc,key) {
  for (const root of doc.querySelectorAll('#chat .ygg-shot-root')) {
    root.dispatchEvent(new doc.defaultView.CustomEvent('studio-photo',{detail:key}));
  }
}
export function attachStudioPanel(item,body) {
  const info = item.拍摄档案;
  if (!info) return;
  const row = $('<div>').css({display:'flex',flexWrap:'wrap',alignItems:'center',gap:'6px',margin:'4px 0 10px',maxWidth:'100%'});
  const image = $('<img>').attr('alt',info.key).css({display:'none',maxWidth:'100%',width:'180px',height:'auto',borderRadius:'8px'});
  const msg = $('<span>').attr('role','status').css({fontSize:'0.85em',overflowWrap:'anywhere'});
  const btn = label => $('<button>').attr('type','button').addClass('menu_button').css({fontSize:'0.9em',margin:0}).text(label);
  const input = $('<input>').attr({type:'file',accept:'image/png,image/jpeg,image/webp'}).hide();
  const remove = btn('移除照片').hide();
  const render = data => {
    if (!data) { image.hide().removeAttr('src'); remove.hide(); return; }
    const url = portraitUrl(data);
    image.one('load error',() => {if (url.startsWith('blob:')) URL.revokeObjectURL(url);}).attr('src',url).show();
    if (typeof data==='string') remove.hide(); else remove.show();
  };
  const save = async file => {
    try {
      await localPortrait(info.key,file);
      render(await readPortrait(info));
      updateFloors(row[0].ownerDocument,info.key);
      msg.text(file ? '已保存在本机' : '照片已移除');
    } catch { msg.text('浏览器未允许保存照片'); }
  };
  if (Number.isInteger(info.depth)) {
    const bar = $('<progress>').attr({max:100,value:info.depth,'aria-label':'催眠深度 '+info.depth}).css({width:'100%',height:'6px',accentColor:'var(--ygg-accent)'});
    body.append(bar);
  }
  body.append(image,row);
  if (info.prompt) row.append(btn('复制外貌提示').on('click',async () => {
    try { await navigator.clipboard.writeText(info.prompt); msg.text('提示词已复制'); }
    catch {
      const box = $('<textarea>').attr('readonly',true).css({width:'100%',minHeight:'5em'}).val(info.prompt);
      msg.empty().append('请手动复制',box);
      box[0].focus(); box[0].select();
    }
  }));
  input.on('change',async e => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    if (!['image/jpeg','image/png','image/webp'].includes(file.type) || file.size > 25*1024*1024) {
      msg.text('请选择 25 MB 以内的 PNG、JPG 或 WebP 图片');return;
    }
    await save(file);
  });
  row.append(btn('本机照片').attr('title','按本人和造型单独保存').on('click',()=>input[0].click()),input,remove.on('click',()=>save(null)),msg);
  readPortrait(info).then(render).catch(()=>msg.text('本地图片存储不可用'));
}
