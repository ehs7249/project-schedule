import {templates} from './templates.js';

export const projectTypes = {seminar:'세미나', sponsorship:'스폰서십', other:'기타'};

export const dateKey = (date) => date.toISOString().slice(0, 10);
export const dateFrom = (key) => new Date(key + 'T00:00:00Z');
export function addDays(key, amount) {
  const date = dateFrom(key);
  date.setUTCDate(date.getUTCDate() + amount);
  return dateKey(date);
}
export const dayDifference = (start, end) => (dateFrom(end) - dateFrom(start)) / 86400000;
export const todayInKorea = () => new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
export const eventDate = (key) => new Intl.DateTimeFormat('ko-KR', {timeZone:'UTC', dateStyle:'full'}).format(dateFrom(key));

function templateTasks(type, date) {
  return (templates[type] ?? []).map(([offset, category, title], index) =>
    ({id:'template-' + index, title, category, date:addDays(date, offset)}));
}

export function makeProject(name, date, type, id = crypto.randomUUID()) {
  return {id, name, date, type, tasks:templateTasks(type, date)};
}

export function reviseProject(project, {name, date, type}) {
  const shift = dayDifference(project.date, date);
  let tasks = project.tasks;
  if (type && type !== project.type) {
    const previous = new Map(templateTasks(project.type, project.date).map(task => [task.id, task]));
    const adjustedTitles = new Set();
    const retained = [];
    for (const task of tasks) {
      const original = previous.get(task.id);
      if (!original) {
        retained.push(task);
        if (task.templateOverride) adjustedTitles.add(task.title);
      } else if (original.date !== task.date) {
        adjustedTitles.add(task.title);
        retained.push({...task, id:crypto.randomUUID(), templateOverride:true});
      }
    }
    const defaults = templateTasks(type, project.date).filter(task => !adjustedTitles.has(task.title));
    tasks = [...defaults, ...retained];
  }
  if (shift) tasks = tasks.map(task => ({...task, date:addDays(task.date, shift)}));
  return {...project, name, date, type, tasks};
}

const lunar = new Intl.DateTimeFormat('en-u-ca-dangi', {timeZone:'UTC', month:'numeric', day:'numeric'});
const holidayCache = new Map();
export function koreanHolidays(year) {
  if (holidayCache.has(year)) return holidayCache.get(year);
  const holidays = new Map();
  const groups = [
    ['신정', ['01-01'], []], ['삼일절', ['03-01'], [0, 6]],
    ['어린이날', ['05-05'], [0, 6]], ['현충일', ['06-06'], []],
    ['광복절', ['08-15'], [0, 6]], ['개천절', ['10-03'], [0, 6]],
    ['한글날', ['10-09'], [0, 6]], ['성탄절', ['12-25'], [0, 6]],
  ].map(([name, dates, weekend]) => ({name, dates:dates.map(date => year + '-' + date), weekend}));
  if (year >= 2026) groups.push({name:'제헌절', dates:[year + '-07-17'], weekend:[0, 6]});
  if (year >= 2026) groups.push({name:'노동절', dates:[year + '-05-01'], weekend:[0, 6]});
  if (year === 2026) groups.push({name:'전국동시지방선거',dates:['2026-06-03'],weekend:[]});
  for (let key = year + '-01-01'; key.startsWith(String(year)); key = addDays(key, 1)) {
    const parts = lunar.formatToParts(dateFrom(key));
    const month = parts.find(part => part.type === 'month').value;
    const day = parts.find(part => part.type === 'day').value;
    if (month === '1' && day === '1') groups.push({name:'설날',dates:[addDays(key,-1),key,addDays(key,1)],weekend:[0]});
    if (month === '4' && day === '8') groups.push({name:'부처님오신날', dates:[key],weekend:[0,6]});
    if (month === '8' && day === '15') groups.push({name:'추석',dates:[addDays(key,-1),key,addDays(key,1)],weekend:[0]});
  }
  for (const group of groups) {
    group.dates.forEach((key, index) => {
      const label = group.dates.length === 3 && index !== 1 ? group.name + ' 연휴' : group.name;
      holidays.set(key, [...(holidays.get(key) || []), label]);
    });
  }
  groups.sort((a,b) => a.dates[0].localeCompare(b.dates[0]));
  for (const {name, dates, weekend} of groups) {
    if (!weekend.length || !dates.some(key => weekend.includes(dateFrom(key).getUTCDay()) || holidays.get(key).length > 1)) continue;
    let substitute = addDays(dates.at(-1), 1);
    while ([0,6].includes(dateFrom(substitute).getUTCDay()) || holidays.has(substitute)) substitute = addDays(substitute, 1);
    holidays.set(substitute, [name + ' 대체공휴일']);
  }
  holidayCache.set(year, holidays);
  return holidays;
}
