import {enableDrag} from './drag.js?v=2';

const storageKey = 'worklog.memo.v1';
const byId = id => document.getElementById(id);
const empty = {notes:[],folders:[],partners:[]};
const isText = value => typeof value === 'string';
const hasText = value => isText(value) && Boolean(value.trim());
const uniqueIds = (items, validate) => Array.isArray(items) &&
  items.every(item => item && hasText(item.id) && validate(item)) &&
  new Set(items.map(item => item.id)).size === items.length;

function validData(data) {
  if (!data || !uniqueIds(data.folders, folder => hasText(folder.name)) ||
      !Array.isArray(data.partners) || !data.partners.every(hasText) ||
      new Set(data.partners.map(name => name.toLowerCase())).size !== data.partners.length) return false;
  const folders = new Set(data.folders.map(folder => folder.id));
  return uniqueIds(data.notes, note => isText(note.partner) && isText(note.project) &&
    hasText(note.body) && (note.folderId === '' || folders.has(note.folderId)));
}

let state = empty;
try {
  const saved = JSON.parse(localStorage.getItem(storageKey));
  if (validData(saved)) state = saved;
} catch {}
let folderId = '';
let editingId;
let nameType;
let pendingAction;
let messageTimer;

function notify(message) {
  const status = byId('memo-status');
  status.textContent = message;
  clearTimeout(messageTimer);
  messageTimer = setTimeout(() => status.textContent = '', 3200);
}

function commit(next) {
  try {
    localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    notify('브라우저 저장 공간이 부족하거나 사용할 수 없어요.');
    return false;
  }
  state = next;
  if (!state.folders.some(folder => folder.id === folderId)) folderId = '';
  render();
  return true;
}

function button(label, className, action) {
  const control = document.createElement('button');
  control.type = 'button';
  control.className = className;
  control.textContent = label;
  control.onclick = action;
  return control;
}

function confirmAction(title, message, action) {
  byId('confirm-title').textContent = title;
  byId('confirm-message').textContent = message;
  pendingAction = action;
  byId('confirm-dialog').showModal();
}

function renderFolders() {
  const container = byId('folders');
  container.replaceChildren();
  for (const folder of [{id:'',name:'폴더 밖 메모'}, ...state.folders]) {
    const row = document.createElement('div');
    row.className = 'folder-row';
    row.dataset.memoDrop = '';
    row.dataset.folderId = folder.id;
    const open = button('', 'folder-open', () => {
      folderId = folder.id;
      render();
      const current = [...container.querySelectorAll('.folder-open')].find(item => item.hasAttribute('aria-current'));
      current?.focus();
    });
    if (folder.id === folderId) open.setAttribute('aria-current', 'true');
    const title = document.createElement('span');
    title.className = 'folder-name';
    title.textContent = folder.name;
    const count = document.createElement('span');
    count.className = 'folder-count';
    count.textContent = state.notes.filter(note => note.folderId === folder.id).length;
    open.append(title,count);
    row.append(open);
    if (folder.id) {
      row.dataset.memoFolderOrder = folder.id;
      const grip = document.createElement('span');
      grip.className = 'memo-folder-grip drag-handle';
      grip.textContent = '⠿';
      grip.title = '끌어서 폴더 순서 변경';
      grip.setAttribute('aria-hidden','true');
      row.prepend(grip);
      enableDrag(grip,{
        label:folder.name,
        target:'[data-memo-folder-order]',
        onDrop:destination=>{
          const from = state.folders.findIndex(entry=>entry.id===folder.id);
          const to = state.folders.findIndex(entry=>entry.id===destination.dataset.memoFolderOrder);
          if (from<0 || to<0 || from===to) return;
          const folders = [...state.folders];
          folders.splice(to,0,folders.splice(from,1)[0]);
          commit({...state,folders});
        },
      });
      const remove = button('삭제','row-delete',()=>confirmAction('폴더 삭제',
        '‘'+folder.name+'’ 폴더를 삭제할까요? 안에 있던 메모는 폴더 밖으로 이동합니다.',()=>{
          commit({...state,
            folders:state.folders.filter(entry=>entry.id!==folder.id),
            notes:state.notes.map(note=>note.folderId===folder.id?{...note,folderId:''}:note),
          });
        }));
      remove.setAttribute('aria-label', folder.name+' 폴더 삭제');
      row.append(remove);
    }
    container.append(row);
  }
}

function renderPartners() {
  const list = byId('partners');
  list.replaceChildren();
  byId('partner-options').replaceChildren(...state.partners.map(name=>new Option(name,name)));
  if (!state.partners.length) {
    const empty = document.createElement('li');
    empty.className = 'empty-hint';
    empty.textContent = '등록된 파트너사가 없어요.';
    list.append(empty);
  }
  for (const partner of state.partners) {
    const row = document.createElement('li');
    row.className = 'partner-row';
    const name = document.createElement('span');
    name.className = 'partner-name';
    name.textContent = partner;
    const remove = button('삭제','row-delete',()=>confirmAction('파트너사 삭제',
      '‘'+partner+'’를 자동완성 목록에서 삭제할까요? 작성한 메모에는 업체명이 남습니다.',()=>{
        commit({...state,partners:state.partners.filter(name=>name!==partner)});
      }));
    remove.setAttribute('aria-label',partner+' 파트너사 삭제');
    row.append(name,remove);
    list.append(row);
  }
}

function moveNote(id, destination) {
  const note = state.notes.find(item=>item.id===id);
  const targetId = destination.dataset.noteId;
  const nextFolder = destination.dataset.folderId;
  if (!note || targetId===id || (!targetId && nextFolder===note.folderId)) return;
  const targetIndex = state.notes.findIndex(item=>item.id===targetId);
  const originalIndex = state.notes.indexOf(note);
  const notes = state.notes.filter(item=>item.id!==id);
  const index = targetIndex<0 ? notes.length : targetIndex;
  notes.splice(index,0,{...note,folderId:nextFolder});
  if (originalIndex!==index || note.folderId!==nextFolder) {
    if (commit({...state,notes})) notify('메모를 옮겼어요.');
  }
}

function renderNotes() {
  const list = byId('memo-list');
  list.replaceChildren();
  list.dataset.folderId = folderId;
  const notes = state.notes.filter(note=>note.folderId===folderId);
  byId('board-title').textContent = state.folders.find(folder=>folder.id===folderId)?.name ?? '폴더 밖 메모';
  byId('memo-count').textContent = '메모 '+notes.length+'개';
  if (!notes.length) {
    const empty = document.createElement('div');
    empty.className = 'empty-board';
    empty.textContent = '아직 메모가 없어요. 메모를 추가하거나 이곳에 끌어다 놓을 수 있어요.';
    list.append(empty);
  }
  for (const note of notes) {
    const card = document.createElement('article');
    card.className = 'memo-card';
    card.dataset.memoDrop = '';
    card.dataset.noteId = note.id;
    card.dataset.folderId = folderId;
    const title = [note.partner,note.project].filter(Boolean).join(' · ');
    const label = title || note.body.slice(0, 45);
    const handle = document.createElement('span');
    handle.className = 'drag-handle';
    handle.title = '끌어서 메모 이동';
    handle.setAttribute('aria-hidden','true');
    handle.textContent = '⠿';
    enableDrag(handle,{label,target:'[data-memo-drop]',onDrop:destination=>moveNote(note.id,destination)});
    const open = button('','memo-open',()=>openMemo(note));
    if (title) {
      const heading = document.createElement('h3');
      heading.textContent = title;
      open.append(heading);
    }
    const preview = document.createElement('p');
    preview.textContent = note.body;
    open.append(preview);
    const remove = button('삭제','row-delete',()=>confirmAction('메모 삭제',
      '‘'+label+'’ 메모를 삭제할까요?',()=>{
        commit({...state,notes:state.notes.filter(item=>item.id!==note.id)});
      }));
    remove.setAttribute('aria-label',label+' 메모 삭제');
    card.append(handle,open,remove);
    list.append(card);
  }
}

function render() {
  renderFolders();
  renderPartners();
  renderNotes();
}

function openMemo(note) {
  editingId = note?.id;
  byId('editor-title').textContent = note?'메모 수정':'메모 추가하기';
  byId('memo-form').reset();
  byId('memo-partner').value = note?.partner ?? '';
  byId('memo-project').value = note?.project ?? '';
  byId('memo-body').value = note?.body ?? '';
  byId('memo-body').setCustomValidity('');
  const select = byId('memo-folder');
  select.replaceChildren(new Option('폴더 밖 메모',''),...state.folders.map(folder=>new Option(folder.name,folder.id)));
  select.value = note?.folderId ?? folderId;
  byId('editor').showModal();
}

byId('add-memo').onclick = () => openMemo();
byId('memo-partner').addEventListener('keydown',event=>{
  if (event.key!=='Tab'||event.shiftKey||event.isComposing) return;
  const input = event.currentTarget;
  const prefix = input.value.trim().toLowerCase();
  if (!prefix || state.partners.some(name=>name.toLowerCase()===prefix)) return;
  const match = state.partners.find(name=>name.toLowerCase().startsWith(prefix));
  if (match) input.value = match;
});

byId('memo-body').oninput = event => event.currentTarget.setCustomValidity('');
byId('memo-form').onsubmit = event => {
  event.preventDefault();
  const body = byId('memo-body');
  if (!body.value.trim()) {
    body.setCustomValidity('메모 내용을 입력해 주세요.');
    body.reportValidity();
    return;
  }
  const note = {
    id:editingId ?? crypto.randomUUID(),
    partner:byId('memo-partner').value.trim(),
    project:byId('memo-project').value.trim(),
    body:body.value.trim(),
    folderId:byId('memo-folder').value,
  };
  const notes = editingId ? state.notes.map(item=>item.id===editingId?note:item) : [...state.notes,note];
  if (commit({...state,notes})) {
    folderId = note.folderId;
    render();
    byId('editor').close();
  }
};

function openName(type) {
  nameType = type;
  const label = type==='folders'?'폴더':'파트너사';
  byId('name-title').textContent = label+' 추가';
  byId('name-label').textContent = label+' 이름';
  byId('name-form').reset();
  byId('name-value').setCustomValidity('');
  byId('name-dialog').showModal();
}
byId('add-folder').onclick = () => openName('folders');
byId('add-partner').onclick = () => openName('partners');
byId('toggle-partners').onclick = event => {
  const control = event.currentTarget;
  const visible = byId('partners').hidden;
  byId('partners').hidden = !visible;
  control.setAttribute('aria-expanded',String(visible));
  control.textContent = (visible?'▾':'▸')+' 파트너사';
};
byId('name-value').oninput = event => event.currentTarget.setCustomValidity('');
byId('name-form').onsubmit = event => {
  event.preventDefault();
  const input = byId('name-value');
  const name = input.value.trim();
  const entries = state[nameType];
  const duplicate = entries.some(item=>(item.name ?? item).toLowerCase()===name.toLowerCase());
  if (!name || duplicate) {
    input.setCustomValidity(duplicate?'이미 등록된 이름이에요.':'이름을 입력해 주세요.');
    input.reportValidity();
    return;
  }
  const item = nameType==='folders'?{id:crypto.randomUUID(),name}:name;
  if (commit({...state,[nameType]:[...entries,item]})) byId('name-dialog').close();
};

byId('confirm-form').onsubmit = event => {
  event.preventDefault();
  byId('confirm-dialog').close();
  pendingAction?.();
};
for (const control of document.querySelectorAll('[data-close]')) {
  control.onclick = () => byId(control.dataset.close).close();
}

byId('backup').onclick = () => {
  const backup = {format:storageKey,...state};
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup,null,2)],{type:'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = '업무-메모장-백업.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};
byId('restore').onclick = () => byId('file').click();
byId('file').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  try {
    const backup = JSON.parse(await file.text());
    if (backup.format!==storageKey || !validData(backup)) throw new Error('Invalid backup');
    const restore = () => {
      const {notes,folders,partners} = backup;
      if (commit({notes,folders,partners})) notify('메모장 백업을 불러왔어요.');
    };
    if (state.notes.length || state.folders.length || state.partners.length) {
      confirmAction('백업 불러오기','현재 메모, 폴더, 파트너사 목록을 백업 파일의 내용으로 바꿀까요?',restore);
    } else restore();
  } catch {
    notify('업무 메모장에서 받은 백업 파일을 선택해 주세요.');
  }
};

render();
