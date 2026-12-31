// studioShell、studioCss、renderCard 由构建器从原卡的「状态栏界面.html」取得。
import {localPortrait,readPortrait,portraitUrl,updateFloors} from './photo-panel.mjs';

const normalize = s => typeof s==='string'?s.replace(/\s+/gu,''):'';
export function photoPlan(message,plans) {
  const text=normalize(message?.message);
  if (!text || message?.role!=='assistant') return '';
  return Object.keys(plans??{}).find(key=>normalize(plans[key]?.开场白)===text)??'';
}

function escapeText(text) {
  return String(text??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    .replaceAll('"','&quot;').replaceAll("'",'&#39;');
}

// 只有已登记的人才有记录。离场、换装和解除不会从原名单中移除。
export function photoRecord(state) {
  const world=state.世界, people=state.角色??{};
  const history=[...new Set(world.历史名单??[])].filter(id=>id!=='玩家');
  const ids=[...new Set([...history,...Object.keys(people)])];
  const controlled={};
  for (const id of ids) {
    const r=people[id];
    if (id==='玩家' || !r || !(Number.isInteger(r.催眠深度) || r.催眠阶段==='已解除')) continue;
    const parts=Object.fromEntries(['口腔','胸部','手部','足部','大腿','私处'].map(k=>[k,{
      level:r.部位程度?.[k]??'未开发',desc:r.部位记录?.[k]??'',
    }]));
    controlled[id]={
      role:r.着装==='便装'?'':r.当前造型??'',
      stage:r.催眠阶段,mode:r.行为模式,depth:r.催眠深度??0,
      thought:r.心声,impression:r.印象,appearance_tag:r.外貌提示,
      development:parts,
      sex_stats:{total:r.累计次数??0,climax_count:r.高潮次数??0,by_part:r.分项次数??{},
        first_time:r.首次记录,last_time:r.最近记录},
    };
  }
  return {
    scene_mode:world.场合==='私下'?'服从态':'日常态',
    focus:world.焦点||'无',mesmerized:history,controlled,
  };
}
function action(el,fn,label) {
  el.setAttribute('role','button');
  el.tabIndex=0;
  if (label) el.setAttribute('aria-label',label);
  el.addEventListener('click',fn);
  el.addEventListener('keydown',event=>{
    if (event.key==='Enter'||event.key===' ') {event.preventDefault();el.click();}
  });
}
async function cropPhoto(file,doc) {
  if (!/^image\/(png|jpeg|webp)$/i.test(file.type)||file.size>25*1024*1024) throw Error('请选择 25 MB 以内的 PNG、JPG 或 WebP 图片');
  const img=await createImageBitmap(file);
  try {
    const w=Math.min(img.width,img.height*2/3), h=w*1.5;
    const canvas=doc.createElement('canvas');
    canvas.height=Math.max(1,Math.round(Math.min(h,600)));
    canvas.width=Math.max(1,Math.round(canvas.height*2/3));
    canvas.getContext('2d').drawImage(img,(img.width-w)/2,(img.height-h)/2,w,h,0,0,canvas.width,canvas.height);
    return await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('无法处理图片')),'image/webp',0.85));
  } finally {img.close();}
}

// 图片设置仍在原来的左侧肖像上打开。顶层对话框避开聊天容器裁剪。
function bindPhotos(root,app) {
  const doc=root.ownerDocument, get=id=>root.getElementById(id);
  const dialog=doc.createElement('dialog'), modal=get('picModal'), overlay=get('overlay');
  dialog.className='photo-dialog';
  dialog.setAttribute('aria-label','设置图片');
  dialog.append(overlay,modal);
  app.append(dialog);
  const tag=get('picCoserTag'), input=get('picFileInput');
  const [copy,upload]=modal.querySelectorAll('.m-btn');
  const copyLabel=copy.textContent,uploadLabel=upload.textContent;
  const close=()=>dialog.close();
  action(modal.querySelector('.m-close'),close,'关闭');
  overlay.addEventListener('click',close);
  dialog.addEventListener('close',()=>{overlay.classList.remove('show');modal.classList.remove('show');});
  let current;
  copy.addEventListener('click',async()=>{
    if (!current?.prompt) {copy.textContent='暂无可复制的提示词';return;}
    try {
      await navigator.clipboard.writeText(current.prompt);
      copy.textContent='提示词已复制';
    } catch {
      const range=doc.createRange();range.selectNodeContents(tag);
      const selection=doc.getSelection();
      selection.removeAllRanges();selection.addRange(range);
      copy.textContent='已选中，请手动复制';
    }
  });
  upload.addEventListener('click',()=>input.click());
  input.addEventListener('change',async()=>{
    const file=input.files?.[0], target=current;
    if (!file||!target) return;
    input.value='';
    try {
      const blob=await cropPhoto(file,doc);
      await localPortrait(target.key,blob);
      updateFloors(doc,target.key);
      if (target===current) close();
    } catch (e) {
      if (target===current) upload.textContent=e.message?.startsWith('请选择')?e.message:'照片保存失败，请检查图片和存储权限';
    }
  });
  return (thumb,info)=>{
    const name=info.name;
    action(thumb,()=>{
      current=info;
      get('picCoserName').textContent=name;
      tag.textContent=info.prompt||'暂无标签 (AI尚未生成该coser的外貌提示词)';
      copy.textContent=copyLabel;upload.textContent=uploadLabel;
      input.value='';
      overlay.classList.add('show');modal.classList.add('show');
      dialog.showModal();
    },'设置图片 - '+name);
    let generation=0;
    const refresh=async()=>{
      const rev=++generation;
      const data=await readPortrait(info).catch(()=>null);
      if (rev!==generation || !thumb.isConnected) return;
      const slot=thumb.firstElementChild, hint=thumb.querySelector('.pic-hint');
      if (!data) {
        if (slot.tagName==='IMG') {
          const empty=doc.createElement('div');empty.className='npc-portrait-empty';empty.textContent='🖼️';
          slot.replaceWith(empty);hint.textContent='点击 🖼️ 上传图片';
        }
        return;
      }
      const img=doc.createElement('img'),url=portraitUrl(data);
      img.className='npc-portrait';img.alt=name;
      const release=()=>{if (url.startsWith('blob:')) URL.revokeObjectURL(url);};
      img.onload=()=>{
        release();
        if (rev!==generation) return;
        slot.replaceWith(img);hint.textContent='点击 🖼️ 更换图片';
      };
      img.onerror=release;img.src=url;
    };
    root.host.addEventListener('studio-photo',e=>{if(e.detail===info.key) refresh();});
    refresh();
  };
}

function renderStatus(root,app,state) {
  const data=photoRecord(state);
  const get=id=>root.getElementById(id);
  get('hypno-scene-mode').textContent=data.scene_mode;
  get('hypno-focus').textContent=data.focus;
  get('hypno-mesmerized').textContent=data.mesmerized.join('、')||'无';
  const entries=Object.entries(data.controlled);
  get('hypno-list-count').textContent=entries.length;
  const list=get('hypno-list-items'),bar=get('listCollapseBar'),body=get('listCollapseBody');
  const populate=()=>{
    if (list.childElementCount) return;
    if (!entries.length) {
      list.innerHTML='<div class="text-block" style="text-align:center; color:var(--text-light); padding:20px;">暂无催眠记录 🌸</div>';
      return;
    }
    const link=bindPhotos(root,app);
    for (const [name,record] of entries) {
      list.insertAdjacentHTML('beforeend',renderCard(name,record));
      const card=list.lastElementChild,arrow=card.querySelector('.toggle-arrow');
      link(card.querySelector('.npc-thumb'),{name,key:name+' · '+(record.role||'便装'),
        prompt:record.appearance_tag==='未知'?'':record.appearance_tag?.trim()});
      arrow.setAttribute('aria-expanded','false');
      action(arrow,()=>arrow.setAttribute('aria-expanded',String(card.classList.toggle('expanded'))),'展开或折叠'+name+'的详细记录');
    }
  };
  const setOpen=open=>{
    bar.classList.toggle('collapsed',!open);body.classList.toggle('hidden',!open);
    bar.setAttribute('aria-expanded',String(open));
    if (open) populate();
  };
  action(bar,()=>setOpen(body.classList.contains('hidden')));
  setOpen(false);
}

function notice(node,text,open) {
  const root=node[0].shadowRoot,doc=root.ownerDocument;
  const foot=doc.createElement('div'),hint=doc.createElement('span');
  foot.className='notice';hint.textContent=text;foot.append(hint);
  if (open) {
    const button=doc.createElement('button');
    button.type='button';button.textContent='打开开局';button.className='m-btn ygg-shot-start';
    button.addEventListener('click',()=>open());foot.append(button);
  }
  root.querySelector('.photo-app').append(foot);
  return node;
}
export function studioFloor(state,{latest=false,preview=false,failed=false}={}) {
  const node=$('<section>').addClass('ygg-floor ygg-shot-root')
    .attr({'aria-label':preview?'开场预览':'催眠记录','data-kind':preview?'preview':latest?'current':'past'})
    .css({display:'block',width:'100%',maxWidth:'100%',minWidth:0,margin:'8px 0',padding:0,background:'transparent',border:0,boxShadow:'none',overflow:'visible'});
  const el=node[0],doc=el.ownerDocument,root=el.attachShadow({mode:'open'});
  const style=doc.createElement('style'),app=doc.createElement('div');
  style.textContent=studioCss;app.className='photo-app';root.append(style,app);
  if (state?.世界) {
    app.innerHTML=studioShell;
    renderStatus(root,app,state);
  }
  if (failed) notice(node,'本轮有内容未记上，以上是已保存的状态。');
  return node;
}

export function studioStart(preview,open,readOnly=false) {
  const state=preview?.();
  const node=studioFloor(state,{preview:true});
  if (readOnly) return notice(node,(state?'仅为开场预览。':'')+'这段聊天没有世界树开局记录，无法还原当前进度。请另开新聊天并确认开局。');
  return notice(node,state?'开场预览，确认开局后开始记录。':'先选择拍摄对象，确认后开始记录。',open);
}
