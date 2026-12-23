import {createClient} from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.89.0/+esm';

const client = createClient(
  'https://qtnmgdbtjpbaoemqclye.supabase.co',
  'sb_publishable_wQjDCWbZiPd_h_0fp054ag_W5QBEHIv',
  {auth:{storageKey:'worklog-sync-session-v1',detectSessionInUrl:false}},
);
const documents = {
  'dayplan-v1':'프로젝트 일정',
  'worklog.v1':'업무일지',
  'worklog.partners':'파트너사 목록',
  'worklog.memo.v1':'업무 메모장',
  'worklog.projects.v1':'프로젝트',
};
const metadataKey = 'worklog-sync-baseline-v1';
const connectedKey = 'worklog-sync-connected-v1';
const nav = document.querySelector('.site-switch');
const isProjectPage = Boolean(document.querySelector('.project-register'));
const isMemoPage = !isProjectPage && Boolean(document.querySelector('.memo-page'));
nav.insertAdjacentHTML('beforeend','<button type="button" class="sync-toggle">기기 연결</button>');
document.body.insertAdjacentHTML('beforeend',`
<dialog id="sync-dialog" aria-labelledby="sync-title">
 <h2 id="sync-title">기기 연결</h2>
 <p role="status" id="sync-status"></p>
 <p id="sync-instructions">회사에서는 연결 코드를 만들고, 집에서는 받은 코드를 입력하세요.</p>
 <p id="sync-memo-notice" hidden>현재 메모는 이 브라우저에 저장돼요. 메모 동기화는 Supabase 설정을 반영한 후 사용할 수 있어요.</p>
 <button type="button" id="sync-code">연결 코드 만들기</button>
 <label for="sync-pair-input">연결 코드</label>
 <input id="sync-pair-input" autocomplete="off" spellcheck="false">
 <button type="button" id="sync-join">이 기기 연결</button>
 <p><input id="sync-code-output" aria-label="생성된 연결 코드" readonly hidden></p>
 <div id="sync-conflict" hidden>
  <button type="button" id="sync-cloud">클라우드 기록 사용</button>
  <button type="button" id="sync-local">이 기기의 기록 사용</button>
 </div>
 <button type="button" id="sync-close">닫기</button>
</dialog>`);
const element = id => document.getElementById(id);
const dialog = element('sync-dialog');
element('sync-memo-notice').hidden = !(isMemoPage || isProjectPage);
if (isProjectPage) element('sync-memo-notice').textContent = '현재 프로젝트는 이 브라우저에 저장돼요. 프로젝트 동기화는 Supabase 설정을 반영한 후 사용할 수 있어요.';
let conflict;
let running = false;

function status(message) {
  element('sync-status').textContent = message;
  document.querySelector('.sync-toggle').title = message;
}

function report(error) {
  console.error('Worklog sync:',error.message);
  const missing = error.code === 'PGRST202';
  status(missing ? 'Supabase SQL Editor에서 설치 SQL을 먼저 실행해 주세요.' : '동기화에 실패했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.');
}

async function rpc(name, parameters) {
  const {data,error} = await client.rpc('worklog_sync_'+name,parameters);
  if (error) throw error;
  return data;
}

async function startSession() {
  const session = await client.auth.getSession();
  if (session.error) throw session.error;
  if (session.data.session) return;
  const {error} = await client.auth.signInAnonymously();
  if (error) throw error;
}

function normalize(value) {
  if (Array.isArray(value)) return value.map(normalize);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.keys(value).sort().map(key=>[key,normalize(value[key])]));
}

async function fingerprint(value) {
  const bytes = new TextEncoder().encode(JSON.stringify(normalize(value)));
  const digest = await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,'0')).join('');
}

function showConflict(value) {
  conflict = value;
  element('sync-conflict').hidden = !value;
  if (value) status(documents[value.name]+'에 이 기기와 클라우드의 변경이 모두 있어요. 사용할 기록을 선택해 주세요.');
}

function readMetadata() {
  return JSON.parse(localStorage.getItem(metadataKey) || '{}');
}

async function upload(name, revision, value) {
  return rpc('write',{p_name:name,p_revision:revision,p_payload:value});
}

function busyEditing() {
  return Boolean(document.querySelector('dialog[open]:not(#sync-dialog), #project-view input:focus, main input:focus, main textarea:focus, main select:focus'));
}

async function sync() {
  if (running || conflict || localStorage.getItem(connectedKey)!=='yes') return;
  running = true;
  let reload = false;
  try {
    const {connected,documents:cloud,memo_supported:memoSupported,projects_supported:projectsSupported} = await rpc('read');
    element('sync-memo-notice').hidden = isProjectPage ? Boolean(projectsSupported) : !isMemoPage || Boolean(memoSupported);
    if (!connected) {
      status('기기 연결이 만료됐어요. 연결 코드로 다시 연결해 주세요.');
      localStorage.removeItem(connectedKey);
      return;
    }
    const metadata = readMetadata();
    for (const name of Object.keys(documents)) {
      if (name==='worklog.memo.v1' && !memoSupported) continue;
      if (name==='worklog.projects.v1' && !projectsSupported) continue;
      const raw = localStorage.getItem(name);
      const local = raw===null ? null : JSON.parse(raw);
      const remote = cloud[name];
      if (local===null && !remote) continue;
      const localHash = local===null ? null : await fingerprint(local);
      const remoteHash = remote ? await fingerprint(remote.payload) : null;
      if (localStorage.getItem(name)!==raw) continue;
      if (localHash===remoteHash) {
        metadata[name]={revision:remote.revision,hash:remoteHash};
      } else if (local!==null && (!remote || metadata[name]?.revision===remote.revision)) {
        const revision = await upload(name,remote?.revision??0,local);
        if (revision===null) continue;
        metadata[name]={revision,hash:localHash};
      } else if (local===null || metadata[name]?.hash===localHash) {
        if (busyEditing()) continue;
        localStorage.setItem(name,JSON.stringify(remote.payload));
        metadata[name]={revision:remote.revision,hash:remoteHash};
        reload = true;
      } else {
        showConflict({name,remote,remoteHash});
        break;
      }
    }
    localStorage.setItem(metadataKey,JSON.stringify(metadata));
    if (!conflict) status('기기 연결됨 · 자동 동기화 사용 중');
    if (reload) location.reload();
  } catch(error) {
    report(error);
  } finally {
    running=false;
  }
}

async function resolveConflict(useCloud) {
  if (running || !conflict) return;
  const {name,remote,remoteHash}=conflict;
  if (!confirm(documents[name]+'을 '+(useCloud?'클라우드 기록':'이 기기의 기록')+'으로 교체할까요?')) return;
  running=true;
  try {
    const metadata=readMetadata();
    if (useCloud) {
      localStorage.setItem(name,JSON.stringify(remote.payload));
      metadata[name]={revision:remote.revision,hash:remoteHash};
    } else {
      const value=JSON.parse(localStorage.getItem(name));
      const revision=await upload(name,remote.revision,value);
      if (revision!==null) metadata[name]={revision,hash:await fingerprint(value)};
    }
    localStorage.setItem(metadataKey,JSON.stringify(metadata));
    showConflict(null);
    if (useCloud) location.reload();
  } catch(error) {
    report(error);
  } finally {
    running=false;
  }
}

async function activate() {
  localStorage.setItem(connectedKey,'yes');
  await sync();
}

document.querySelector('.sync-toggle').onclick=()=>{
  dialog.showModal();
  if (!conflict) sync();
};
element('sync-close').onclick=()=>dialog.close();
element('sync-cloud').onclick=()=>resolveConflict(true);
element('sync-local').onclick=()=>resolveConflict(false);

element('sync-code').onclick=async event=>{
  if (localStorage.getItem(connectedKey)!=='yes'&&!confirm('이 브라우저의 업무일지와 프로젝트 기록을 Supabase에 저장하고 동기화를 시작할까요?'))return;
  event.currentTarget.disabled=true;
  try {
    await startSession();
    const code=await rpc('pair_code');
    const output=element('sync-code-output');
    output.value=code;
    output.hidden=false;
    output.select();
    await activate();
    if (!conflict) status('연결 코드를 다른 기기에 입력하세요. 15분 동안 한 번 사용할 수 있어요.');
  } catch(error) {
    report(error);
  } finally {
    element('sync-code').disabled=false;
  }
};
element('sync-join').onclick=async ()=>{
  const code=element('sync-pair-input').value.trim();
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(code)) {
    status('연결 코드를 확인해 주세요.');
    return;
  }
  element('sync-join').disabled=true;
  try {
    await startSession();
    if (!await rpc('join',{p_code:code})) {
      status('연결 코드가 만료되었거나 이미 사용됐어요.');
      return;
    }
    element('sync-pair-input').value='';
    await activate();
  } catch(error) {
    report(error);
  } finally {
    element('sync-join').disabled=false;
  }
};

setInterval(sync,4000);
window.addEventListener('online',sync);
window.addEventListener('focus',sync);
sync();
