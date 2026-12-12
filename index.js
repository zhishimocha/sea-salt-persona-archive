import { power_user } from '../../../power-user.js';
import { chat, chat_metadata, saveMetadata, characters, getRequestHeaders, saveSettings, saveSettingsDebounced, eventSource, event_types, getThumbnailUrl } from '../../../../script.js';
import { groups } from '../../../group-chats.js';
import { getCurrentConnectionObj, getUserAvatars, setUserAvatar, user_avatar, updatePersonaConnectionsAvatarList } from '../../../personas.js';
import { extension_settings, extensionTypes } from '../../../extensions.js';

import { timestampToMoment } from '../../../utils.js';

const KEY='sea_salt_persona_archive';
const defaults={theme:'native',perPage:5,inner:5,sort:'asc',auto:true,count:true,summary:false};
let cfg,root,native,page=0,query='',filter='all',batch=false,focus=null,selectedFolder=null,lastCurrent='',expanded=new Set(),more=new Set(),picked=new Set(),settings=false,menu=null,avatars=[],busy=false;
const name=id=>power_user.personas[id]||id;
const descriptor=id=>power_user.persona_descriptions[id]||{};
const links=id=>Array.isArray(descriptor(id).connections)?descriptor(id).connections:[];
const key=c=>c.type+':'+c.id;
const current=()=>{const c=getCurrentConnectionObj();return c?key(c):''};
const title=k=>{if(k==='unbound')return '未绑定人设';const i=k.indexOf(':'),type=k.slice(0,i),id=k.slice(i+1);return (type==='group'?groups.find(x=>String(x.id)===id):characters.find(x=>x.avatar===id))?.name||id.replace(/\.(png|webp|jpe?g)$/i,'')};
const save=()=>saveSettingsDebounced();
function el(tag,cls='',txt=''){const n=document.createElement(tag);n.className=cls;n.textContent=txt;return n}
function button(label,fn,parent,tip=label){const b=el('button','menu_button',label);b.type='button';b.title=tip;b.addEventListener('click',e=>{e.stopPropagation();fn()});parent.append(b);return b}
function iconButton(icon,tip,fn,p){const b=button('',fn,p,tip);b.setAttribute('aria-label',tip);b.append(el('i','fa-solid '+icon));return b}
function select(opts,value,fn,p){const s=el('select');for(const [v,t] of opts){const o=el('option','',t);o.value=v;s.append(o)}s.value=value;s.onchange=()=>fn(s.value);p.append(s);return s}
function checkbox(value,fn,p){const i=el('input');i.type='checkbox';i.checked=value;i.onclick=e=>e.stopPropagation();i.onchange=()=>fn(i.checked);p.append(i);return i}
function set(k,v){cfg.options[k]=v;save();page=0;render()}
function clean(raw){const o={...defaults};for(const k of ['auto','count','summary'])if(typeof raw?.options?.[k]==='boolean')o[k]=raw.options[k];for(const k of ['inner','perPage'])if([5,10,20].includes(raw?.options?.[k]))o[k]=raw.options[k];if(['native','sea','porcelain','letter'].includes(raw?.options?.theme))o.theme=raw.options.theme;if(['asc','desc','frequent','recent'].includes(raw?.options?.sort))o.sort=raw.options.sort;const notes=Object.create(null),parents=Object.create(null);for(const [k,v] of Object.entries(raw?.notes||{}))if(typeof v==='string')notes[k]=v.slice(0,2000);for(const [k,v] of Object.entries(raw?.parents||{}))if(typeof v==='string'&&k!==v)parents[k]=v;return {options:o,notes,parents}}
function exportConfig(){const url=URL.createObjectURL(new Blob([JSON.stringify(cfg,null,2)],{type:'application/json'}));const a=el('a');a.href=url;a.download='sea-salt-persona-archive.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
function importConfig(){const i=el('input');i.type='file';i.accept='.json';i.onchange=async()=>{try{const raw=JSON.parse(await i.files[0].text());if(!raw.options||!raw.notes||!raw.parents)throw Error('格式不符');if(!confirm('覆盖插件配置？不会修改原生人设。'))return;cfg=extension_settings[KEY]=clean(raw);save();render()}catch(e){alert('导入失败：'+e.message)}};i.click()}
async function refresh(){if(busy)return;busy=true;try{const next=await getUserAvatars(false);if(Array.isArray(next))avatars=next;render()}catch(e){console.error(KEY,e)}finally{busy=false}}
function matches(id){return [name(id),cfg.notes[id]||'',cfg.options.summary?descriptor(id).description||'':''].join(' ').toLowerCase().includes(query.toLowerCase())}
function sorted(ids){return ids.sort((a,b)=>name(a).localeCompare(name(b),'zh-CN')*(cfg.options.sort==='desc'?-1:1))}
function rows(ids){const s=new Set(ids);const child=id=>cfg.parents[id]&&s.has(cfg.parents[id])&&!cfg.parents[cfg.parents[id]];const result=[];for(const id of sorted([...ids]).filter(id=>!child(id))){result.push([id,false]);for(const c of sorted([...ids]).filter(c=>child(c)&&cfg.parents[c]===id))result.push([c,true])}return result}
function row(id,k,child,p){const r=el('div','ssa-row'+(child?' ssa-child':'')+(!focus&&user_avatar===id&&(!selectedFolder||selectedFolder===k)?' selected':''));if(batch)checkbox(picked.has(id),v=>{v?picked.add(id):picked.delete(id);render()},r);if(child){r.append(el('i','fa-regular fa-bookmark ssa-tier-icon'))}else{const img=el('img');img.src=getThumbnailUrl('persona',id);img.alt='';r.append(img)}const n=el('div','ssa-name',name(id));const tiers=avatars.filter(x=>cfg.parents[x]===id).length;if(!child&&tiers)n.append(el('span','ssa-note',tiers+'个身份档位'));if(cfg.notes[id])n.append(el('span','ssa-note ssa-persona-note',cfg.notes[id]));if(cfg.options.summary&&descriptor(id).description)n.append(el('span','ssa-summary',descriptor(id).description));r.append(n);r.onclick=async()=>{if(batch){picked.has(id)?picked.delete(id):picked.add(id)}else{focus=null;selectedFolder=k;await setUserAvatar(id)}render()};button('···',()=>{menu=menu===id?null:id;render()},r,'人设管理');p.append(r);
if(menu===id){const m=el('div','ssa-toolbar ssa-actions');button('备注',()=>openNoteEditor(id),m);button('关联已有档位',()=>{const candidates=avatars.filter(x=>x!==id&&!cfg.parents[x]&&!Object.values(cfg.parents).includes(x));const input=prompt('输入要关联为子档位的原生人设名称（必须唯一）');if(input===null)return;const found=candidates.filter(x=>name(x)===input);if(found.length!==1||cfg.parents[id]){alert('名称不唯一或不支持多层档位');return}cfg.parents[found[0]]=id;save();menu=null;render()},m);if(cfg.parents[id])button('取消档位关联',()=>{delete cfg.parents[id];save();menu=null;render()},m);button('创建新档位',async()=>{await createTier(id)},m);p.append(m)}}
function openNoteEditor(id){
 const panel=document.querySelector('#PersonaManagement');if(!panel)return;
 if(panel.querySelector('.ssa-note-dialog'))return;
 const dialog=el('dialog','ssa-note-dialog');dialog.setAttribute('aria-label','编辑备注');
 const header=el('div','ssa-note-dialog-header');
 header.append(el('span','','备注 · '+name(id)));
 iconButton('fa-xmark','关闭',()=>dialog.close(),header);
 dialog.append(header);
 const input=el('textarea','text_pole');input.value=cfg.notes[id]||'';input.placeholder='填写备注';input.maxLength=2000;input.rows=4;input.setAttribute('aria-label','备注');dialog.append(input);
 const actions=el('div','ssa-note-dialog-actions');
 button('取消',()=>dialog.close(),actions);
 button('保存',()=>{const value=input.value.trim();if(value)cfg.notes[id]=value;else delete cfg.notes[id];save();menu=null;dialog.close();render()},actions).classList.add('ssa-note-save');
 dialog.append(actions);panel.append(dialog);
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});
 try{dialog.showModal();input.focus()}catch(e){dialog.remove();console.error(KEY,e)}
}
async function createTier(id){if(cfg.parents[id]){alert('请从主档案创建档位');return}const before=new Set(await getUserAvatars(false));await setUserAvatar(id);const btn=document.querySelector('#persona_duplicate_button');if(!btn){alert('原生复制按钮不可用');return}btn.click();alert('请在原生复制窗口确认，复制完成后使用「关联已有档位」建立关系。新档位仍是独立原生人设。');menu=null;render()}
function renderSettings(p){const s=el('div','ssa-settings');const line=(label,fn)=>{const l=el('label','',label);fn(l);s.append(l)};line('主题',l=>select([['native','跟随酒馆'],['sea','海盐蓝'],['porcelain','青花瓷'],['letter','旧时笺']],cfg.options.theme,v=>set('theme',v),l));for(const [k,t] of [['perPage','每页角色'],['inner','初始人设数']])line(t,l=>select([['5','5'],['10','10'],['20','20']],String(cfg.options[k]),v=>set(k,Number(v)),l));for(const [k,t] of [['auto','自动展开当前角色'],['count','显示人设数量'],['summary','显示描述摘要']])line(t,l=>checkbox(cfg.options[k],v=>set(k,v),l));const b=el('div','ssa-toolbar ssa-settings-grid');button('导出配置',exportConfig,b);button('导入配置',importConfig,b);button('重新读取绑定',refresh,b);button('恢复默认设置',()=>{cfg.options={...defaults};save();render()},b);button('原生列表',()=>{root.hidden=true;setArchiveControls(false);document.querySelector('#PersonaManagement')?.classList.remove('ssa-sea-panel');document.querySelector('#create_dummy_persona')?.parentElement?.classList.remove('ssa-native-hidden');native.classList.remove('ssa-native-hidden');document.querySelector('#ssa-return').hidden=false},b);s.append(b);p.append(s)}

const VERSION='1.0.13';
let updateState='unknown',updateMessage='',updateBusy=false,filterOpen=false,lastUpdateCheck=0;
function extensionTarget(){
 const id=Object.keys(extensionTypes).find(x=>x.split('/').pop()==='sea-salt-persona-archive');
 if(!id)throw Error('未找到插件安装目录，请通过原生扩展管理更新');
 return {extensionName:id.split('/').pop(),global:extensionTypes[id]==='global'};
}
async function extensionRequest(action){
 const res=await originalFetch('/api/extensions/'+action,{method:'POST',headers:getRequestHeaders(),body:JSON.stringify(extensionTarget())});
 if(!res.ok)throw Error((await res.text()).slice(0,180)||res.statusText);
 return await res.json();
}
async function checkForUpdate(){
 if(updateBusy||Date.now()-lastUpdateCheck<30000)return;
 updateBusy=true;lastUpdateCheck=Date.now();
 try{
  const result=await extensionRequest('version');
  if(!result.remoteUrl||typeof result.isUpToDate!=='boolean')throw Error('未找到可更新的 Git 仓库');
  updateState=result.isUpToDate?'idle':'available';
  updateMessage=result.isUpToDate?'当前已是最新版本':'发现新版本，点击立即更新';
 }catch(e){updateMessage='自动检查失败，将自动重试';console.debug(KEY,e)}
 finally{updateBusy=false;refreshUpdateIcon()}
}
function refreshUpdateIcon(){
 const b=root?.querySelector('.ssa-update-trigger');if(!b)return;
 b.disabled=updateBusy;
 b.title=updateBusy?'正在处理版本更新':updateMessage||('当前版本 v'+VERSION+' · 自动检查中');
 b.setAttribute('aria-label',b.title);
 b.querySelector('.ssa-update-dot')?.remove();
 if(updateState==='available')b.append(el('span','ssa-update-dot'));
}
async function installAvailableUpdate(){
 if(updateBusy||updateState!=='available')return;
 updateBusy=true;updateMessage='正在更新…';refreshUpdateIcon();
 let reloading=false;
 try{
  await saveSettings();
  const result=await extensionRequest('update');
  if(typeof result.isUpToDate!=='boolean')throw Error('无法确认更新结果');
  updateState='idle';updateMessage='更新完成，正在刷新';
  reloading=true;location.reload();
 }catch(e){updateMessage='更新失败，可再次点击重试：'+e.message;alert(updateMessage)}
 finally{if(!reloading){updateBusy=false;refreshUpdateIcon()}}
}
function renderFilter(p){
 const panel=el('div','ssa-filter-panel');
 const section=(label,opts,value,action)=>{
  panel.append(el('div','ssa-filter-label',label));
  const group=el('div','ssa-filter-options');group.setAttribute('role','group');group.setAttribute('aria-label',label);
  for(const [v,t] of opts){const b=button(t,()=>action(v),group);b.classList.toggle('ssa-choice-active',v===value);b.setAttribute('aria-pressed',String(v===value));}
  panel.append(group);
 };
 section('显示范围',[['all','全部'],['bound','已绑定'],['unbound','未绑定']],filter,v=>{if(v==='unbound'&&filter!==v)expanded.add('unbound');filter=v;page=0;render()});
 section('排列方式',[['asc','A–Z'],['desc','Z–A'],['frequent','最常游玩'],['recent','最近游玩']],cfg.options.sort,v=>set('sort',v));
 p.append(panel);
}
async function unlink(){const ids=[...picked];if(!ids.length)return;const count=ids.reduce((n,id)=>n+links(id).length,0);if(!confirm('解除 '+ids.length+' 个人设的全部角色/群组绑定（'+count+' 条）？不会解除独立聊天锁定。'))return;for(const id of ids){if(power_user.persona_descriptions[id]&&Array.isArray(descriptor(id).connections))descriptor(id).connections=[]}save();picked.clear();await getUserAvatars(true);await refresh()}
let deletingBatch=false;
async function remove(){
 if(deletingBatch)return;
 const ids=[...picked].filter(id=>avatars.includes(id)&&Object.hasOwn(power_user.personas,id));
 if(!ids.length)return;
 const info=ids.map(id=>name(id)).join('、');
 if(!confirm('确认永久删除选中的 '+ids.length+' 个人设？\n'+info+'\n此操作不可撤销，不会删除角色卡或聊天记录。历史聊天中的人设锁定可能失效。'))return;
 deletingBatch=true;
 const failed=[],removed=[];let metadataChanged=false;
 try{
  for(const id of ids){
   try{
    const res=await originalFetch('/api/avatars/delete',{method:'POST',headers:getRequestHeaders(),body:JSON.stringify({avatar:id})});
    if(!res.ok)throw Error('HTTP '+res.status);
    delete power_user.personas[id];delete power_user.persona_descriptions[id];
    delete cfg.notes[id];delete cfg.parents[id];
    for(const child of Object.keys(cfg.parents))if(cfg.parents[child]===id)delete cfg.parents[child];
    if(power_user.default_persona===id)power_user.default_persona=null;
    if(chat_metadata.persona===id){delete chat_metadata.persona;metadataChanged=true}
    removed.push(id);picked.delete(id);avatars=avatars.filter(x=>x!==id);
   }catch(e){failed.push(id);console.error(KEY,'删除人设失败',id,e)}
  }
  if(metadataChanged)await saveMetadata();
  await saveSettings();
  const remaining=await getUserAvatars(true);
  if(removed.includes(user_avatar)&&remaining.length){
   const next=[chat_metadata.persona,power_user.default_persona,...remaining].find(id=>remaining.includes(id));
   if(next)await setUserAvatar(next,{toastPersonaNameChange:false,navigateToCurrent:true});
  }
  await saveSettings();
  await refresh();
  if(failed.length)alert('已删除 '+removed.length+' 项；失败 '+failed.length+' 项，失败项仍保留勾选，可重试。');
  else {batch=false;globalThis.toastr?.success('已删除 '+removed.length+' 个人设')}
 }catch(e){alert('已删除 '+removed.length+' 项，后续刷新或保存失败：'+e.message)}
 finally{deletingBatch=false;render()}
}
function render(loadHistory=true){if(!root||root.hidden)return;const active=document.activeElement;const wasSearch=active?.id==='ssa-search';const caret=wasSearch?active.selectionStart:null;root.replaceChildren();root.classList.toggle('sea',cfg.options.theme!=='native');const panel=document.querySelector('#PersonaManagement');if(panel){panel.classList.toggle('ssa-sea-panel',cfg.options.theme!=='native');panel.dataset.ssaTheme=cfg.options.theme;}const c=current();if(c!==lastCurrent){lastCurrent=c;focus=null;selectedFolder=c;if(cfg.options.auto){expanded=new Set(c?[c]:[]);if(filter==='unbound')expanded.add('unbound');page=0}}
const top=el('div','ssa-toolbar');const brand=el('span','ssa-brand');brand.append(el('i','fa-solid fa-book-open'),document.createTextNode(' 海盐人设档案'));top.append(brand);const upd=iconButton('fa-arrows-rotate','版本更新',()=>{if(updateState==='available')void installAvailableUpdate();else if(!updateBusy)globalThis.toastr?.info(updateMessage||'正在自动检查更新')},top);upd.classList.add('ssa-update-trigger');iconButton('fa-list-check','批量管理',()=>{batch=!batch;if(!batch)picked.clear();render()},top);iconButton('fa-gear','设置',()=>{settings=!settings;render()},top);root.append(top);refreshUpdateIcon();
const bar=el('div','ssa-toolbar ssa-searchbar');const search=el('input','text_pole');search.id='ssa-search';search.type='text';search.placeholder='搜索人设 / 备注';search.value=query;search.style.flex='1';search.oninput=()=>{query=search.value;page=0;render()};bar.append(search);const filterButton=button(({all:'全部',bound:'已绑定',unbound:'未绑定'})[filter],()=>{filterOpen=!filterOpen;render(false)},bar,'筛选与排序');filterButton.classList.add('ssa-filter-trigger');filterButton.setAttribute('aria-expanded',String(filterOpen));filterButton.append(el('i','fa-solid fa-sliders'));root.append(bar);if(filterOpen)renderFilter(root);if(settings)renderSettings(root);if(batch){const b=el('div','ssa-toolbar ssa-batchbar');b.append(el('span','ssa-batch-count','已选 '+picked.size+' 项'));const actions=el('div','ssa-batch-actions');button('解除绑定',unlink,actions);button(deletingBatch?'删除中…':'删除',remove,actions).disabled=deletingBatch;button('清空选择',()=>{picked.clear();render()},actions);b.append(actions);root.append(b)}
const map=new Map();for(const id of avatars){if(!power_user.personas[id])continue;const ks=[...new Set(links(id).filter(x=>x&&x.type&&x.id).map(key))];for(const k of ks.length?ks:['unbound']){if(filter==='bound'&&k==='unbound'||filter==='unbound'&&k!=='unbound')continue;if(!matches(id)&&!title(k).toLowerCase().includes(query.toLowerCase()))continue;if(!map.has(k))map.set(k,[]);map.get(k).push(id)}}
if(loadHistory)queueActivity(map.keys());const keys=[...map.keys()].sort((a,b)=>compareFolders(a,b,c));const total=Math.max(1,Math.ceil(keys.length/cfg.options.perPage));page=Math.min(page,total-1);for(const k of keys.slice(page*cfg.options.perPage,(page+1)*cfg.options.perPage)){const f=el('div','ssa-folder');const open=expanded.has(k)||!!query;const h=el('div','ssa-row ssa-folder-head'+(focus===k?' selected':''));h.append(el('i','fa-regular '+(open?'fa-folder-open':'fa-folder')),el('span','ssa-name',title(k)));if(cfg.options.count)h.append(el('span','ssa-count',String(map.get(k).length)));h.append(el('i','fa-solid '+(open?'fa-chevron-down':'fa-chevron-right')+' ssa-chevron'));h.onclick=()=>{if(expanded.has(k)){expanded.delete(k);focus=k}else{expanded.add(k);focus=k}render()};f.append(h);if(open){const items=rows(map.get(k));for(const [id,child] of items.slice(0,more.has(k)?Infinity:cfg.options.inner))row(id,k,child,f);if(items.length>cfg.options.inner)button(more.has(k)?'收起':'展开更多',()=>{more.has(k)?more.delete(k):more.add(k);render()},f)}root.append(f)}
if(!keys.length)root.append(el('div','','没有匹配的人设'));const nav=el('div','ssa-pager');const prev=button('‹',()=>{page--;render()},nav);prev.disabled=page===0;nav.append(el('span','',page+1+' / '+total));const next=button('›',()=>{page++;render()},nav);next.disabled=page>=total-1;root.append(nav);if(wasSearch){search.focus();if(caret!==null)search.setSelectionRange(caret,caret)}}

const activity=new Map(), scanned=new Set(), pending=new Set();
let scanning=false;
const activitySort=()=>cfg.options.sort==='frequent';
function nativeRecent(k){const i=k.indexOf(':'),type=k.slice(0,i),id=k.slice(i+1);const item=type==='group'?groups.find(g=>String(g.id)===id):characters.find(ch=>ch.avatar===id);return Number(item?.date_last_chat)||0;}
function noteActivity(k,stamp){
 if(!k||k==='unbound'||!Number.isFinite(stamp)||stamp<=0)return;
 let a=activity.get(k);if(!a)activity.set(k,a={days:new Set(),last:0});
 const d=new Date(stamp);a.days.add(d.getFullYear()+'-'+(d.getMonth()+1)+'-'+d.getDate());a.last=Math.max(a.last,stamp);
}
function readActivity(k,messages){
 for(const msg of messages)if(msg?.is_user===true&&!msg.is_system&&msg.send_date){
  const date=timestampToMoment(msg.send_date);if(date.isValid())noteActivity(k,date.valueOf());
 }
}
async function historyRequest(path,body){
 const res=await originalFetch(path,{method:'POST',headers:getRequestHeaders(),body:JSON.stringify(body)});
 if(!res.ok)throw Error('HTTP '+res.status);
 const data=await res.json();if(data?.error)throw Error('历史记录读取失败');return data;
}
async function scanActivity(k){
 const i=k.indexOf(':'),type=k.slice(0,i),id=k.slice(i+1);
 if(type==='group'){
  const group=groups.find(g=>String(g.id)===id);if(!group)return false;
  for(const chatId of new Set([...(group.chats||[]),group.chat_id].filter(Boolean))){
   const messages=await historyRequest('/api/chats/group/get',{id:chatId});if(!Array.isArray(messages))throw Error('群聊格式异常');readActivity(k,messages);
  }
 }else{
  const ch=characters.find(x=>x.avatar===id);if(!ch)return false;
  const data=await historyRequest('/api/characters/chats',{avatar_url:id});
  if(!data||typeof data!=='object')throw Error('聊天列表格式异常');
  for(const item of Object.values(data)){
   if(!item?.file_name)continue;
   const messages=await historyRequest('/api/chats/get',{avatar_url:id,ch_name:ch.name,file_name:item.file_name.replace(/\.jsonl$/,'')});
   if(!Array.isArray(messages))throw Error('聊天格式异常');readActivity(k,messages);
  }
 }
 return true;
}
function queueActivity(keys){
 if(!activitySort())return;
 for(const k of keys)if(k!=='unbound'&&!scanned.has(k))pending.add(k);
 if(scanning||!pending.size)return;
 scanning=true;
 void (async()=>{
  try{
   while(pending.size){
    const k=pending.values().next().value;pending.delete(k);
    try{if(await scanActivity(k))scanned.add(k)}catch(e){console.warn(KEY,'历史游玩统计未完整读取',k,e)}
   }
  }finally{scanning=false;if(root&&!root.hidden&&activitySort()){render(false)}}
 })();
}
function compareFolders(a,b,c){
 if(a===b)return 0;
 if(a==='unbound')return 1;if(b==='unbound')return -1;
 const alphabetical=()=>title(a).localeCompare(title(b),'zh-CN');
 if(cfg.options.sort==='recent')return nativeRecent(b)-nativeRecent(a)||alphabetical();
 if(activitySort()){
  const x=activity.get(a),y=activity.get(b);
  if(cfg.options.sort==='frequent'){const diff=(y?.days.size||0)-(x?.days.size||0);if(diff)return diff;}
  return (y?.last||0)-(x?.last||0)||alphabetical();
 }
 return a===c?-1:b===c?1:alphabetical()*(cfg.options.sort==='desc'?-1:1);
}
function onUserMessage(index){
 const k=current(),msg=chat[index];if(!k||!msg?.is_user||msg.is_system)return;
 readActivity(k,[msg]);if(activitySort()&&root&&!root.hidden)render();
}

let creatingPersona=false;
async function createBoundPersona(){
 if(creatingPersona)return;
 const nativeButton=document.querySelector('#create_dummy_persona');if(!nativeButton)return;
 const connection=getCurrentConnectionObj();
 if(!connection?.id){nativeButton.click();return}
 const target={type:connection.type,id:connection.id};
 const before=new Set(Object.keys(power_user.personas));
 creatingPersona=true;
 try{
  const pending=jQuery(nativeButton).triggerHandler('click');
  if(!pending||typeof pending.then!=='function'){globalThis.toastr?.warning('当前酒馆版本无法确认创建结果，请手动绑定');return}
  await pending;
  const created=Object.keys(power_user.personas).filter(id=>!before.has(id));
  if(!created.length)return;
  if(created.length!==1){globalThis.toastr?.warning('检测到多个人设变化，请手动绑定');return}
  const id=created[0],desc=power_user.persona_descriptions[id];if(!desc)return;
  const existing=Array.isArray(desc.connections)?desc.connections:[];
  if(!existing.some(c=>c.type===target.type&&String(c.id)===String(target.id)))desc.connections=[...existing,target];
  await saveSettings();
  const next=await getUserAvatars(false);if(Array.isArray(next))avatars=next;
  const k=key(target);expanded.add(k);if(current()===k){selectedFolder=k;focus=k;page=0}
  if(filter==='unbound')filter='all';
  render();
  if(user_avatar===id)updatePersonaConnectionsAvatarList();
  globalThis.toastr?.success('新人设已绑定至 '+title(k));
 }catch(e){console.error(KEY,e);globalThis.toastr?.warning('创建或绑定未能确认，请检查人设列表')}
 finally{creatingPersona=false}
}
function setArchiveControls(enabled){
 const originalDelete=document.querySelector('#persona_delete_button');
 originalDelete?.classList.toggle('ssa-native-hidden',enabled);
 const heading=document.querySelector('#persona_description')?.previousElementSibling;
 if(!heading||heading.tagName!=='H4')return;
 let create=heading.querySelector('.ssa-create-persona');
 if(!create){create=button('创建',()=>void createBoundPersona(),heading,'创建新人设');create.classList.add('ssa-create-persona');}
 create.hidden=!enabled;
 let del=heading.querySelector('.ssa-description-delete');
 if(!del){del=iconButton('fa-skull','删除当前人设（U）',()=>document.querySelector('#persona_delete_button')?.click(),heading);del.classList.add('ssa-description-delete');heading.insertBefore(del,create);}
 del.hidden=!enabled;
}
function mount(){native=document.querySelector('#user_avatar_block');if(!native||document.querySelector('#ssa-root'))return;cfg=extension_settings[KEY]=clean(extension_settings[KEY]);root=el('section');root.id='ssa-root';native.before(root);setArchiveControls(true);const nativeBar=document.querySelector('#create_dummy_persona')?.parentElement;nativeBar?.classList.add('ssa-native-hidden');const back=el('button','','返回海盐人设档案');back.id='ssa-return';back.hidden=true;back.onclick=()=>{back.hidden=true;root.hidden=false;setArchiveControls(true);nativeBar?.classList.add('ssa-native-hidden');native.classList.add('ssa-native-hidden');refresh()};native.before(back);native.classList.add('ssa-native-hidden');new MutationObserver(()=>refresh()).observe(native,{childList:true,subtree:true,attributes:true,attributeFilter:['class','data-avatar-id']});if(event_types.CHAT_CHANGED)eventSource.on(event_types.CHAT_CHANGED,refresh);if(event_types.MESSAGE_SENT)eventSource.on(event_types.MESSAGE_SENT,onUserMessage);refresh();void checkForUpdate();setInterval(()=>{if(!document.hidden)void checkForUpdate()},300000);document.addEventListener('visibilitychange',()=>{if(!document.hidden)void checkForUpdate()});window.addEventListener('online',()=>{lastUpdateCheck=0;void checkForUpdate()})}
// Observe only successful updates of this extension, leaving native update handling intact.
const originalFetch=window.fetch;
let reloadPending=false;
window.fetch=async function(input,init){
 const response=await originalFetch.apply(this,arguments);
 try{
  const url=new URL(typeof input==='string'?input:input.url,location.href);
  if(url.origin===location.origin&&response.ok&&['/api/chats/save','/api/chats/group/save'].includes(url.pathname)&&cfg?.options.sort==='recent'&&root&&!root.hidden)render(false);
  if(url.origin===location.origin&&url.pathname==='/api/extensions/update'&&response.ok&&typeof init?.body==='string'){
   const req=JSON.parse(init.body);
   if(String(req.extensionName).split('/').pop()==='sea-salt-persona-archive'){
    const data=await response.clone().json();
    if(data.isUpToDate===false&&!reloadPending){
     reloadPending=true;
     setTimeout(async()=>{try{await saveSettings();location.reload()}catch(e){reloadPending=false;console.error(KEY,e)}},1200);
    }
   }
  }
 }catch(e){console.debug(KEY,e)}
 return response;
};
jQuery(mount);
