import {enableDrag} from './drag.js?v=2';
import {addDays, dateFrom, dateKey, dayDifference, eventDate, koreanHolidays, makeProject, projectTypes, reviseProject, todayInKorea} from './data.js?v=5';

const icons = {
  calendar:'<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4m8-4v4m-7 8h2m3 0h2"/>',
  plus:'<path d="M12 5v14M5 12h14"/>',
  left:'<path d="m15 18-6-6 6-6"/>',
  right:'<path d="m9 18 6-6-6-6"/>',
  flag:'<path d="M5 21V4m0 1c5-5 9 4 15 0v11c-6 4-10-5-15 0"/>',
  grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  check:'<circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/>',
  close:'<path d="m6 6 12 12M18 6 6 18"/>',
  folder:'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  'folder-plus':'<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM12 10v6m-3-3h6"/>',
  trash:'<path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7"/>',
  grip:'<path d="M9 5h.01M15 5h.01M9 12h.01M15 12h.01M9 19h.01M15 19h.01" stroke-width="3.5"/>',
};
const icon = (name) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
const byId = (id) => document.getElementById(id);
for (const element of document.querySelectorAll('[data-icon]')) element.insertAdjacentHTML('afterbegin', icon(element.dataset.icon));

const taskColors = {
  purple:{label:'나의 업무', name:'보라색'},
  green:{label:'업체', name:'초록색'},
  red:{label:'내부 업무', name:'주황색'},
  blue:{label:'행사 후', name:'파란색'},
};
const legacyStyles = {'운영':'operations','제작':'production','홍보':'promotion','후속':'followup'};
const storageKey = 'dayplan-v1';
const today = todayInKorea();
let saved;
try { saved = JSON.parse(localStorage.getItem(storageKey)); } catch {}
const demo = makeProject('11월 세미나', today.slice(0,4) + '-11-20', 'seminar', 'sample');
const projects = Array.isArray(saved?.projects) ? saved.projects : [demo];
const folders = Array.isArray(saved?.folders) ? saved.folders : [];
const collapsed = new Set();
let active = projects.find(project => project.id === saved?.active) || projects[0];
let visibleMonth = (active?.date ?? today).slice(0,7) + '-01';
let expanded = new Set();
let monthHover;
let monthHoverTimer;
let editing = null;
let toastTimer;
let confirmDelete;

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify({projects, folders, active:active?.id ?? null}));
  } catch {
    document.querySelector('.sidebar-footer').textContent = '브라우저 저장 공간을 사용할 수 없습니다.';
  }
}

function exportData() {
  const backup = {format:storageKey, projects, folders, active:active?.id ?? null};
  const url = URL.createObjectURL(new Blob([JSON.stringify(backup, null, 2)], {type:'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'project-schedule-' + today + '.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function validBackup(backup) {
  const validText = value => typeof value === 'string' && value.trim().length > 0;
  const validDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(dateFrom(value).getTime()) && dateKey(dateFrom(value)) === value;
  const validList = (list, validate) => Array.isArray(list) &&
    list.every(item => item && validText(item.id) && validate(item)) &&
    new Set(list.map(item => item.id)).size === list.length;
  if (backup?.format !== storageKey || !validList(backup.folders, folder => validText(folder.name))) return false;
  const folderIds = new Set(backup.folders.map(folder => folder.id));
  return validList(backup.projects, project =>
    validText(project.name) && validDate(project.date) &&
    (!project.type || Object.hasOwn(projectTypes, project.type)) &&
    (project.folderId == null || folderIds.has(project.folderId)) &&
    validList(project.tasks, task => validText(task.title) && validDate(task.date) &&
      (Object.hasOwn(taskColors, task.category) || Object.hasOwn(legacyStyles, task.category))));
}

byId('export-data').onclick = exportData;
byId('import-data').onclick = () => byId('backup-file').click();
byId('backup-file').onchange = async (event) => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  let backup;
  try {
    backup = JSON.parse(await file.text());
    if (!validBackup(backup)) throw new Error('Invalid backup');
  } catch {
    notify('올바른 프로젝트 스케줄 백업 파일을 선택해 주세요.');
    return;
  }
  const next = backup.projects.find(project => project.id === backup.active) ?? backup.projects[0];
  try {
    if (localStorage.getItem(storageKey) !== null &&
      !window.confirm('이 주소에 저장된 일정을 백업 파일의 일정으로 바꿀까요?')) return;
    localStorage.setItem(storageKey, JSON.stringify({
      projects:backup.projects, folders:backup.folders, active:next?.id ?? null,
    }));
  } catch {
    notify('브라우저에 일정을 저장하지 못했어요.');
    return;
  }
  location.reload();
};

function showMonth(key, revealDate = false) {
  const month = key.slice(0,7) + '-01';
  if (visibleMonth !== month) expanded.clear();
  visibleMonth = month;
  if (revealDate && active.tasks.filter(task => task.date === key).length > 3) expanded.add(key);
  renderCalendar();
}

function selectProject(project) {
  active = project;
  save();
  visibleMonth = project.date.slice(0,7) + '-01';
  expanded = new Set();
  render();
}

function projectTab(project) {
  const button = document.createElement('button');
  button.className = 'project-tab';
  if (project === active) button.setAttribute('aria-current','page');
  button.innerHTML = '<span class="tab-icon">' + icon('calendar') + '</span><span class="tab-caption"><strong></strong><small></small></span><span class="drag-handle">' + icon('grip') + '</span>';
  button.querySelector('strong').textContent = project.name;
  button.querySelector('small').textContent = project.date.replaceAll('-', '.');
  button.onclick = () => selectProject(project);
  enableDrag(button, {
    label:project.name,
    target:'[data-folder-drop]',
    onStart:() => byId('projects').classList.add('sorting-project'),
    onEnd:() => byId('projects').classList.remove('sorting-project'),
    onDrop:(destination) => {
      const folderId = destination.dataset.folderDrop || null;
      if ((project.folderId ?? null) === folderId) return;
      project.folderId = folderId;
      collapsed.delete(folderId);
      save();
      renderProjects();
      const folder = folders.find(entry => entry.id === folderId);
      notify(folder ? '‘' + folder.name + '’ 폴더로 프로젝트를 옮겼어요.' : '폴더 밖으로 프로젝트를 옮겼어요.');
    },
  });
  return button;
}

function renderProjects() {
  byId('project-count').textContent = projects.length;
  const navigation = byId('projects');
  navigation.replaceChildren();
  for (const folder of folders) {
    const group = document.createElement('div');
    group.className = 'folder-group';
    const row = document.createElement('div');
    row.className = 'folder-row';
    row.dataset.folderOrder = folder.id;
    const header = document.createElement('button');
    header.className = 'folder-tab';
    header.dataset.folderDrop = folder.id;
    const isOpen = !collapsed.has(folder.id);
    header.setAttribute('aria-expanded', String(isOpen));
    header.innerHTML = icon('folder') + '<span class="folder-name"></span><small></small><span class="drag-handle" title="끌어서 폴더 순서 변경">' + icon('grip') + '</span>' + icon('right');
    header.querySelector('.folder-name').textContent = folder.name;
    const members = projects.filter(project => project.folderId === folder.id);
    header.querySelector('small').textContent = members.length;
    header.onclick = () => {
      if (isOpen) collapsed.add(folder.id);
      else collapsed.delete(folder.id);
      renderProjects();
      navigation.querySelector('[data-folder-drop="' + CSS.escape(folder.id) + '"]').focus();
    };
    enableDrag(header, {
      label:folder.name,
      target:'[data-folder-order]',
      onDrop:(destination) => {
        const from = folders.indexOf(folder);
        const to = folders.findIndex(entry => entry.id === destination.dataset.folderOrder);
        if (to < 0 || from === to) return;
        folders.splice(from, 1);
        folders.splice(to, 0, folder);
        save();
        renderProjects();
        notify('폴더 순서를 바꿨어요.');
      },
    });
    const remove = document.createElement('button');
    remove.className = 'folder-delete';
    remove.setAttribute('aria-label', folder.name + ' 폴더 삭제');
    remove.title = '폴더 삭제';
    remove.innerHTML = icon('trash');
    remove.onclick = () => askDelete('폴더 삭제', folder.name,
      ' 폴더를 삭제할까요? 폴더 안의 프로젝트는 폴더 밖으로 옮깁니다.', () => {
        for (const project of members) project.folderId = null;
        folders.splice(folders.indexOf(folder), 1);
        collapsed.delete(folder.id);
        save();
        renderProjects();
        notify('폴더를 삭제했어요.');
      });
    row.append(header, remove);
    group.append(row);
    if (isOpen && members.length) {
      const list = document.createElement('div');
      list.className = 'folder-members';
      list.append(...members.map(projectTab));
      group.append(list);
    }
    navigation.append(group);
  }
  const loose = projects.filter(project => !folders.some(folder => folder.id === project.folderId));
  if (folders.length) {
    const root = document.createElement('div');
    root.className = 'root-drop';
    root.dataset.folderDrop = '';
    root.textContent = '폴더 밖 프로젝트';
    navigation.append(root);
  }
  navigation.append(...loose.map(projectTab));
}

function render() {
  renderProjects();
  byId('project-view').hidden = !active;
  byId('empty-state').hidden = Boolean(active);
  if (!active) return;
  byId('crumb').textContent = active.name;
  byId('title').textContent = active.name;
  renderSummary();
  byId('event-date').textContent = eventDate(active.date);
  renderCalendar();
}

function renderSummary() {
  const count = '업무 ' + active.tasks.length + '개';
  const type = projectTypes[active.type];
  byId('description').textContent = type ? type + ' · ' + count : count;
}

function taskButton(task) {
  const button = document.createElement('button');
  button.className = 'task ' + (Object.hasOwn(taskColors, task.category) ? 'task-' + task.category : legacyStyles[task.category]);
  button.dataset.task = task.id;
  const title = document.createElement('span');
  title.className = 'task-name';
  title.textContent = task.title;
  button.innerHTML = '<span class="drag-handle">' + icon('grip') + '</span>';
  button.append(title);
  button.title = task.title;
  enableDrag(button, {
    label:task.title,
    target:'.day[data-date]',
    onDrop:(destination) => moveTask(task.id, destination.dataset.date),
    onHover:handleMonthHover,
    onEnd:() => handleMonthHover(null),
  });
  button.onclick = () => {
    editing = task.id;
    const diff = dayDifference(active.date, task.date);
    byId('task-title').textContent = task.title;
    byId('task-offset').textContent = (diff === 0 ? 'D-DAY' : 'D' + (diff > 0 ? '+' : '') + diff);
    byId('task-date').value = task.date;
    byId('task-dialog').showModal();
  };
  return button;
}

function renderCalendar() {
  const first = dateFrom(visibleMonth);
  const month = first.getUTCMonth();
  const year = first.getUTCFullYear();
  byId('month').textContent = year + '년 ' + (month + 1) + '월';
  const nextMonth = dateKey(new Date(Date.UTC(year, month+1, 1)));
  const cells = Math.ceil((first.getUTCDay() + dayDifference(visibleMonth, nextMonth)) / 7) * 7;
  const start = addDays(visibleMonth, -first.getUTCDay());
  const list = document.createDocumentFragment();
  for (let index = 0; index < cells; index++) {
    const key = addDays(start, index);
    const date = dateFrom(key);
    const isEvent = key === active.date;
    const holidays = koreanHolidays(date.getUTCFullYear()).get(key) || [];
    const cell = document.createElement('div');
    cell.dataset.date = key;
    cell.addEventListener('dblclick', (event) => {
      if (!event.target.closest('button')) openAddTask(key);
    });
    cell.className = 'day';
    cell.setAttribute('aria-label', eventDate(key));
    if (date.getUTCMonth() !== month) cell.classList.add('outside');
    if (index % 7 === 0 || holidays.length) cell.classList.add('red');
    if (index % 7 === 6 && !holidays.length) cell.classList.add('blue');
    if (isEvent) cell.classList.add('event-day');
    if (key === today) cell.classList.add('current-day');
    const header = document.createElement('div');
    header.className = 'day-header';
    const number = document.createElement('span');
    number.className = 'day-number';
    number.textContent = date.getUTCDate();
    header.append(number);
    if (isEvent) {
      const badge = document.createElement('span');
      badge.className = 'dday';
      badge.textContent = 'D-DAY';
      header.append(badge);
    }
    cell.append(header);
    if (holidays.length) {
      const label = document.createElement('div');
      label.className = 'task holiday';
      label.title = holidays.join(' · ');
      label.textContent = label.title;
      cell.append(label);
    }
    if (isEvent) {
      const label = document.createElement('div');
      label.className = 'task event';
      label.title = active.name + ' (행사일)';
      label.textContent = label.title;
      cell.append(label);
    }
    const tasks = active.tasks.filter(task => task.date === key);
    const showAll = expanded.has(key);
    for (const task of tasks.slice(0, showAll ? tasks.length : 3)) cell.append(taskButton(task));
    if (tasks.length > 3) {
      const more = document.createElement('button');
      more.className = 'more';
      more.setAttribute('aria-expanded', String(showAll));
      more.textContent = showAll ? '접기' : '+ ' + (tasks.length - 3) + '개 업무';
      more.onclick = () => {
        if (showAll) expanded.delete(key);
        else expanded.add(key);
        renderCalendar();
        byId('days').querySelector('[data-date="' + key + '"] .more').focus();
      };
      cell.append(more);
    }
    list.append(cell);
  }
  byId('days').replaceChildren(list);
}

function handleMonthHover(hit) {
  const arrow = hit?.closest('#prev, #next');
  if (monthHover === arrow) return;
  clearTimeout(monthHoverTimer);
  monthHover = arrow;
  if (arrow) monthHoverTimer = setTimeout(() => monthStep(arrow.id === 'prev' ? -1 : 1), 650);
}

function notify(message) {
  clearTimeout(toastTimer);
  const toast = byId('toast');
  toast.textContent = message;
  toast.classList.add('visible');
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 3200);
}

function moveTask(id, key) {
  const task = active.tasks.find(entry => entry.id === id);
  if (!task || task.date === key) return;
  task.date = key;
  save();
  showMonth(key, true);
  notify(eventDate(key) + '로 업무를 옮겼어요.');
}

function monthStep(amount) {
  const date = dateFrom(visibleMonth);
  date.setUTCMonth(date.getUTCMonth() + amount);
  showMonth(dateKey(date));
}

const currentYear = Number(today.slice(0,4));
const dateField = byId('project-date');
dateField.min = currentYear + '-01-01';
dateField.max = (currentYear + 1) + '-12-31';
byId('date-range').textContent = currentYear + '년부터 ' + (currentYear + 1) + '년까지 선택할 수 있어요.';
byId('project-name').oninput = (event) => event.target.setCustomValidity('');
byId('create').onclick = byId('create-empty').onclick = () => {
  byId('create-form').reset();
  byId('project-name').setCustomValidity('');
  dateField.value = today;
  byId('new-project').showModal();
};
byId('create-form').onsubmit = (event) => {
  event.preventDefault();
  const nameField = byId('project-name');
  const name = nameField.value.trim();
  if (!name) {
    nameField.setCustomValidity('프로젝트 이름을 입력해 주세요.');
    nameField.reportValidity();
    return;
  }
  const project = makeProject(name, dateField.value, byId('project-type').value);
  projects.push(project);
  byId('new-project').close();
  selectProject(project);
};
byId('move-form').onsubmit = (event) => {
  event.preventDefault();
  byId('task-dialog').close();
  moveTask(editing, byId('task-date').value);
};
function requiredName(field, message) {
  const value = field.value.trim();
  if (!value) {
    field.setCustomValidity(message);
    field.reportValidity();
  }
  return value;
}

byId('edit-project').onclick = () => {
  const name = byId('edit-name');
  const date = byId('edit-date');
  const type = byId('edit-type');
  name.setCustomValidity('');
  name.value = active.name;
  date.min = active.date < dateField.min ? active.date : dateField.min;
  date.max = active.date > dateField.max ? active.date : dateField.max;
  date.value = active.date;
  const options = Object.entries(projectTypes).map(([value, label]) => new Option(label, value));
  if (!active.type) options.unshift(new Option('미지정', ''));
  type.replaceChildren(...options);
  type.value = active.type ?? '';
  byId('edit-type-note').textContent = active.type
    ? '유형을 변경하면 기본 업무를 교체합니다. 직접 추가하거나 날짜를 조정한 업무는 유지됩니다.'
    : '유형을 선택하면 기존 업무에 새 유형의 기본 업무가 추가됩니다.';
  byId('edit-dialog').showModal();
};
byId('edit-form').onsubmit = (event) => {
  event.preventDefault();
  const name = requiredName(byId('edit-name'), '행사명을 입력해 주세요.');
  if (!name) return;
  const date = byId('edit-date').value;
  const type = byId('edit-type').value;
  const scheduleChanged = date !== active.date || type !== (active.type ?? '');
  Object.assign(active, reviseProject(active, {name, date, type}));
  byId('edit-dialog').close();
  if (scheduleChanged) selectProject(active);
  else {
    save();
    render();
  }
  notify('행사 정보를 저장했어요.');
};

for (const id of ['folder-name','new-task-name','edit-name']) {
  byId(id).oninput = (event) => event.target.setCustomValidity('');
}

byId('create-folder').onclick = () => {
  byId('folder-form').reset();
  byId('folder-name').setCustomValidity('');
  byId('folder-dialog').showModal();
};
byId('folder-form').onsubmit = (event) => {
  event.preventDefault();
  const name = requiredName(byId('folder-name'), '폴더 이름을 입력해 주세요.');
  if (!name) return;
  folders.push({id:crypto.randomUUID(), name});
  save();
  byId('folder-dialog').close();
  renderProjects();
};

function openAddTask(date) {
  byId('add-form').reset();
  byId('new-task-name').setCustomValidity('');
  byId('new-task-date').value = date;
  byId('add-dialog').showModal();
}
byId('add-task').onclick = () => {
  const date = visibleMonth.slice(0,7) === active.date.slice(0,7) ? active.date : visibleMonth;
  openAddTask(date);
};
byId('add-form').onsubmit = (event) => {
  event.preventDefault();
  const title = requiredName(byId('new-task-name'), '업무 이름을 입력해 주세요.');
  if (!title) return;
  const date = byId('new-task-date').value;
  active.tasks.push({id:crypto.randomUUID(), title, date, category:byId('new-task-category').value});
  save();
  byId('add-dialog').close();
  renderSummary();
  showMonth(date, true);
  notify('업무를 추가했어요.');
};

function askDelete(title, name, detail, action) {
  byId('delete-title').textContent = title;
  byId('delete-message').textContent = '‘' + name + '’' + detail;
  confirmDelete = action;
  byId('delete-dialog').showModal();
}

byId('delete-project').onclick = () => {
  const project = active;
  askDelete('프로젝트 삭제', project.name, ' 프로젝트와 모든 업무를 삭제할까요?', () => {
    const index = projects.indexOf(project);
    projects.splice(index, 1);
    const next = projects[index] ?? projects.at(-1);
    if (next) {
      collapsed.delete(next.folderId);
      selectProject(next);
    } else {
      active = null;
      save();
      render();
    }
    notify('프로젝트를 삭제했어요.');
  });
};
byId('delete-task').onclick = () => {
  const task = active.tasks.find(entry => entry.id === editing);
  askDelete('업무 삭제', task.title, ' 업무를 삭제할까요?', () => {
    active.tasks = active.tasks.filter(entry => entry !== task);
    byId('task-dialog').close();
    save();
    renderSummary();
    renderCalendar();
    notify('업무를 삭제했어요.');
  });
};
byId('delete-form').onsubmit = (event) => {
  event.preventDefault();
  byId('delete-dialog').close();
  confirmDelete();
};

for (const button of document.querySelectorAll('[data-close]')) button.onclick = () => byId(button.dataset.close).close();

byId('prev').onclick = () => monthStep(-1);
byId('next').onclick = () => monthStep(1);
byId('today').onclick = () => showMonth(today);
byId('go-event').onclick = () => showMonth(active.date);
for (const [value, label] of Object.entries(projectTypes)) {
  byId('project-type').add(new Option(label, value));
}
for (const [color, {label, name}] of Object.entries(taskColors)) {
  byId('new-task-category').add(new Option(name + ' · ' + label, color));
}
const legend = Object.entries(taskColors).map(([color, {label}]) => ['task-' + color, label]);
legend.push(['event','행사일'], ['holiday','공휴일']);
for (const [category, name] of legend) {
  const label = document.createElement('span');
  label.className = 'legend-item ' + category;
  label.textContent = name;
  byId('legend').append(label);
}
render();
