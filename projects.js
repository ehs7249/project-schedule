import {enableDrag} from './drag.js?v=2';

const key = 'worklog.projects.v1';
const $ = id => document.getElementById(id);
const fields = [
  ['mdf','MDF ID'], ['projectName','프로젝트 네임'], ['amount','플랜 업로드 금액'],
  ['planApproved','플랜 승인 여부'], ['nqc','NQC'], ['nqcUploaded','NQC 업로드 여부'], ['mco','MCO'],
];
const text = value => typeof value === 'string';
const filled = value => text(value) && Boolean(value.trim());
const unique = (items, validate) => Array.isArray(items) &&
  items.every(item => item && filled(item.id) && validate(item)) && new Set(items.map(item => item.id)).size === items.length;
const valid = data => data && text(data.po) &&
  unique(data.partners, item => filled(item.name) && text(item.memo)) &&
  unique(data.projects, item => filled(item.title) && data.partners.some(partner => partner.id === item.partnerId) &&
    fields.every(([name]) => name === 'planApproved' || name === 'nqcUploaded' ? typeof item[name] === 'boolean' : text(item[name])));

let state = {po:'',partners:[],projects:[]};
try {
  const saved = JSON.parse(localStorage.getItem(key));
  if (valid(saved)) state = saved;
} catch {}
const expanded = new Set();
let editingPartner;
let editingProject;
let confirmCallback;
let statusTimer;

function message(value) {
  $('memo-status').textContent = value;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => $('memo-status').textContent = '', 3200);
}
function commit(next) {
  try { localStorage.setItem(key, JSON.stringify(next)); }
  catch { message('브라우저에 저장하지 못했어요.'); return false; }
  state = next;
  render();
  return true;
}
function node(tag, className = '', content = '') {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = content;
  return element;
}
function button(label, action, className = '') {
  const element = node('button',className,label);
  element.type = 'button';
  element.onclick = action;
  return element;
}
function confirmAction(title, description, action) {
  $('register-confirm-title').textContent = title;
  $('register-confirm-message').textContent = description;
  confirmCallback = action;
  $('register-confirm').showModal();
}
function handle(label, target, onDrop) {
  const grip = node('span','register-drag drag-handle','⠿');
  grip.title = label;
  grip.setAttribute('aria-hidden','true');
  enableDrag(grip,{label,target,onDrop});
  return grip;
}

function movePartner(id, destination) {
  const to = state.partners.findIndex(item => item.id === destination.dataset.registerPartner);
  const from = state.partners.findIndex(item => item.id === id);
  if (from < 0 || to < 0 || from === to) return;
  const partners = [...state.partners];
  partners.splice(to,0,partners.splice(from,1)[0]);
  commit({...state,partners});
}

function moveProject(project, destination) {
  const partnerId = destination.dataset.partnerId || destination.dataset.registerPartner;
  const targetId = destination.dataset.registerProject;
  if (targetId === project.id || (!targetId && partnerId === project.partnerId)) return;
  const to = state.projects.findIndex(item => item.id === targetId);
  const projects = state.projects.filter(item => item.id !== project.id);
  projects.splice(to < 0 ? projects.length : to,0,{...project,partnerId});
  commit({...state,projects});
}

function renderProject(project) {
  const card = node('article','register-project');
  card.dataset.registerProject = project.id;
  card.dataset.partnerId = project.partnerId;
  const head = node('div','register-project-head');
  const toggle = button('',() => {
    const willOpen = !expanded.has(project.id);
    if (willOpen) expanded.add(project.id);
    else expanded.delete(project.id);
    updateOpen();
  },'project-toggle');
  const arrow = node('span');
  arrow.setAttribute('aria-hidden','true');
  toggle.append(arrow,document.createTextNode(project.title));
  const panel = node('dl','register-fields');
  panel.id = 'fields-'+project.id;
  toggle.setAttribute('aria-controls',panel.id);
  function updateOpen() {
    const open = expanded.has(project.id);
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded',String(open));
    arrow.textContent = open ? '▾' : '▸';
  }
  updateOpen();
  const editButton = button('수정',() => openProject(project.partnerId,project),'row-delete');
  editButton.setAttribute('aria-label',project.title+' 수정');
  const remove = button('삭제',() => confirmAction('프로젝트 삭제','‘'+project.title+'’ 프로젝트를 삭제할까요?',() => {
    if (commit({...state,projects:state.projects.filter(item => item.id !== project.id)})) expanded.delete(project.id);
  }),'row-delete');
  remove.setAttribute('aria-label',project.title+' 삭제');
  head.append(handle(project.title,'[data-register-project], [data-register-partner]',destination=>moveProject(project,destination)),toggle,editButton,remove);
  for (const [name,label] of fields) {
    const row = node('div');
    const value = node('dd');
    if (typeof project[name] === 'boolean') {
      const check = node('input');
      check.type = 'checkbox';
      check.checked = project[name];
      check.setAttribute('aria-label',label);
      check.onchange = () => {
        if (!commit({...state,projects:state.projects.map(item => item.id === project.id ? {...item,[name]:check.checked} : item)})) {
          check.checked = project[name];
        }
      };
      value.append(check);
    } else value.textContent = project[name];
    row.append(node('dt','',label),value);
    panel.append(row);
  }
  card.append(head,panel);
  return card;
}

function renderPartner(partner) {
  const section = node('section','register-partner');
  section.dataset.registerPartner = partner.id;
  const top = node('div','partner-top');
  const controls = node('div','partner-actions');
  const add = button('＋ 프로젝트',() => openProject(partner.id));
  add.setAttribute('aria-label',partner.name+' 프로젝트 추가');
  const edit = button('수정',() => openPartner(partner));
  edit.setAttribute('aria-label',partner.name+' 파트너사 수정');
  const projects = state.projects.filter(item => item.partnerId === partner.id);
  const remove = button('삭제',() => confirmAction('파트너사 삭제',
    '‘'+partner.name+'’와 소속 프로젝트 '+projects.length+'개를 삭제할까요?',() => {
      commit({...state,partners:state.partners.filter(item => item.id !== partner.id),
        projects:state.projects.filter(item => item.partnerId !== partner.id)});
    }),'row-delete');
  remove.setAttribute('aria-label',partner.name+' 파트너사 삭제');
  controls.append(add,edit,remove);
  top.append(handle(partner.name,'[data-register-partner]',destination=>movePartner(partner.id,destination)),node('h3','',partner.name),controls);
  section.append(top);
  if (partner.memo) section.append(node('p','register-partner-memo',partner.memo));
  const list = node('div','register-projects');
  if (projects.length) list.append(...projects.map(renderProject));
  else list.append(node('p','empty-hint','프로젝트를 추가하거나 여기로 끌어오세요.'));
  section.append(list);
  return section;
}

function render() {
  const list = $('register-partners');
  list.replaceChildren(...state.partners.map(renderPartner));
  if (!state.partners.length) list.append(node('p','empty-board','파트너사를 추가한 뒤 프로젝트를 등록하세요.'));
}
function openPartner(partner) {
  editingPartner = partner?.id;
  $('partner-editor-title').textContent = partner ? '파트너사 수정' : '파트너사 추가';
  $('partner-name').value = partner?.name ?? '';
  $('partner-name').setCustomValidity('');
  $('partner-memo').value = partner?.memo ?? '';
  $('partner-editor').showModal();
}
function openProject(partnerId, project) {
  editingProject = project?.id;
  const form = $('project-form');
  form.reset();
  form.elements.title.setCustomValidity('');
  $('project-editor-title').textContent = project ? '프로젝트 수정' : '프로젝트 추가';
  $('project-partner').replaceChildren(...state.partners.map(partner=>new Option(partner.name,partner.id)));
  form.elements.partnerId.value = partnerId;
  if (project) {
    form.elements.title.value = project.title;
    for (const [name] of fields) {
      const input = form.elements.namedItem(name);
      if (input.type === 'checkbox') input.checked = project[name];
      else input.value = project[name];
    }
  }
  $('project-editor').showModal();
}
$('po-number').value = state.po;
$('po-form').onsubmit = event => {
  event.preventDefault();
  if (commit({...state,po:$('po-number').value.trim()})) message('PO 넘버를 저장했어요.');
};
$('add-register-partner').onclick = () => openPartner();
$('partner-name').oninput = event => event.currentTarget.setCustomValidity('');
$('partner-form').onsubmit = event => {
  event.preventDefault();
  const input = $('partner-name');
  const name = input.value.trim();
  const duplicate = state.partners.some(item => item.id !== editingPartner && item.name.toLowerCase() === name.toLowerCase());
  if (!name || duplicate) {
    input.setCustomValidity(duplicate ? '이미 등록된 파트너사예요.' : '파트너사 이름을 입력해 주세요.');
    input.reportValidity();
    return;
  }
  const partner = {id:editingPartner ?? crypto.randomUUID(),name,memo:$('partner-memo').value.trim()};
  const partners = editingPartner ? state.partners.map(item => item.id === editingPartner ? partner : item) : [...state.partners,partner];
  if (commit({...state,partners})) $('partner-editor').close();
};
$('project-form').elements.title.oninput = event => event.currentTarget.setCustomValidity('');
$('project-form').onsubmit = event => {
  event.preventDefault();
  const {elements} = event.currentTarget;
  const title = elements.title.value.trim();
  if (!title) {
    elements.title.setCustomValidity('프로젝트명을 입력해 주세요.');
    elements.title.reportValidity();
    return;
  }
  const project = {id:editingProject ?? crypto.randomUUID(),title,partnerId:elements.partnerId.value};
  for (const [name] of fields) {
    const input = elements.namedItem(name);
    project[name] = input.type === 'checkbox' ? input.checked : input.value.trim();
  }
  const projects = editingProject ? state.projects.map(item => item.id === editingProject ? project : item) : [...state.projects,project];
  expanded.add(project.id);
  if (commit({...state,projects})) $('project-editor').close();
};
$('register-confirm-form').onsubmit = event => {
  event.preventDefault();
  $('register-confirm').close();
  confirmCallback?.();
};
for (const control of document.querySelectorAll('[data-close]')) control.onclick = () => $(control.dataset.close).close();

$('backup').onclick = () => {
  const url = URL.createObjectURL(new Blob([JSON.stringify({format:key,...state},null,2)],{type:'application/json'}));
  const link = node('a');
  link.href = url;
  link.download = '프로젝트-백업.json';
  link.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
};
$('restore').onclick = () => $('file').click();
$('file').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  let backup;
  try { backup = JSON.parse(await file.text()); }
  catch { message('백업 파일을 읽지 못했어요.'); return; }
  if (backup?.format !== key || !valid(backup)) {
    message('프로젝트 페이지에서 받은 백업 파일을 선택해 주세요.');
    return;
  }
  const restore = () => {
    const {po,partners,projects} = backup;
    if (commit({po,partners,projects})) {
      $('po-number').value = po;
      message('프로젝트 백업을 불러왔어요.');
    }
  };
  if (state.po || state.partners.length) confirmAction('백업 불러오기','현재 PO 넘버와 프로젝트를 백업 파일 내용으로 바꿀까요?',restore);
  else restore();
};
render();
