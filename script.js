'use strict';

const $ = id => document.getElementById(id);
const key = 'jobtrack.applications.v1';
const stages = [...$('stage').options].slice(1).map(option => option.value);
const statuses = [...$('result').options].map(option => option.value);
const colors = ['blue','orange','purple','purple','gray'];
const groups = ['다가오는 일정','일정 미정','지난 일정','전형 종료'];
let records = [], editing = null, deleting = null, snapshot = null, noticeTimer;

// 저장이 막히거나 데이터가 손상된 경우 원본을 보존한다.
function valid(row) {
  return row && Number.isSafeInteger(row.id) && typeof row.company === 'string'
    && row.company.trim() && stages.includes(row.stage) && statuses.includes(row.result)
    && typeof row.memo === 'string' && Number.isFinite(row.updated)
    && (row.when === '' || (typeof row.when === 'string'
      && /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(row.when)
      && Number.isFinite(Date.parse(row.when))));
}
function loadRecords() {
  try {
    snapshot = localStorage.getItem(key);
    const data = snapshot === null ? [] : JSON.parse(snapshot);
    if (!Array.isArray(data) || !data.every(valid)
        || new Set(data.map(row => row.id)).size !== data.length) throw Error();
    records = data;
    $('warning').textContent = '';
    $('add').disabled = false;
    render();
  } catch {
    $('warning').textContent = '저장된 기록을 불러올 수 없어요. 설정 확인 후 새로고침해 주세요.';
    $('add').disabled = true;
    $('lists').replaceChildren();
  }
}
function commit(next, dialog, error, message) {
  try {
    if (snapshot !== localStorage.getItem(key)) {
      $(error).textContent = '다른 창에서 기록이 변경됐어요. 새로고침한 뒤 다시 시도해 주세요.';
      return;
    }
    const output = JSON.stringify(next);
    localStorage.setItem(key, output);
    snapshot = output;
  } catch {
    $(error).textContent = '저장하지 못했어요. 브라우저의 사이트 데이터 설정과 저장 공간을 확인해 주세요.';
    return;
  }
  records = next;
  $(dialog).close();
  render();
  $('notice').textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => $('notice').textContent = '', 2000);
}

function element(tag, cls, text) {
  const node = document.createElement(tag);
  node.className = cls;
  node.textContent = text;
  return node;
}
function dateLabel(value) {
  const dt = new Date(value);
  const year = dt.getFullYear() === new Date().getFullYear() ? '' : value.slice(0,4) + '.';
  return year + value.slice(5,10).replace('-', '/') + '(' + '일월화수목금토'[dt.getDay()] + ') ' + value.slice(11);
}
function renderRow(item, group) {
  const line = element('div','row','');
  const badge = element('span','badge ' + colors[stages.indexOf(item.stage)],item.stage);
  const status = group === 3
    ? element('span','badge ' + (item.result === '최종 합격' ? 'green' : 'red'), item.result)
    : element('span','when',item.when ? dateLabel(item.when) : '일정 미정');
  const controls = element('div','manage','');
  const edit = element('button','edit','수정');
  const del = element('button','delete','삭제');
  edit.onclick = () => openForm(item);
  del.onclick = () => {
    deleting = item.id;
    $('target').textContent = item.company + ' · ' + item.stage + (item.when ? ' · ' + dateLabel(item.when) : '');
    $('deleteError').textContent = '';
    $('confirm').showModal();
  };
  controls.append(edit, del);
  line.append(element('b','',item.company), badge, status, element('span','note',item.memo || '—'), controls);
  return line;
}
function render() {
  const now = new Date();
  now.setSeconds(0,0);
  $('today').textContent = now.toLocaleDateString('ko-KR',{year:'numeric',month:'long',day:'numeric',weekday:'short'});
  const lists = [[],[],[],[]];
  for (const item of records) {
    const group = item.result !== '진행 중' ? 3 : !item.when ? 1 : new Date(item.when) < now ? 2 : 0;
    lists[group].push(item);
  }
  // 같은 시각이면 먼저 등록한 건이 위에 오도록 원래 순서를 유지한다.
  lists[0].sort((a,b) => a.when.localeCompare(b.when));
  lists[2].sort((a,b) => b.when.localeCompare(a.when));
  for (const i of [1,3]) lists[i].sort((a,b) => b.updated - a.updated);
  $('active').textContent = records.length - lists[3].length + '건';
  $('due').textContent = lists[0].filter(r => new Date(r.when).toDateString() === now.toDateString()).length + '건';
  $('done').textContent = lists[3].length + '건';
  $('lists').replaceChildren();
  lists.forEach((items,i) => {
    if (i && !items.length) return;
    const section = element('section','card','');
    const title = element('h2','',groups[i]);
    title.append(element('span','count',String(items.length)));
    section.append(title);
    if (!records.length) {
      section.append($('empty').content.cloneNode(true));
      section.querySelector('#first').onclick = () => openForm();
    } else if (!items.length) {
      section.append(element('p','blank','다가오는 일정이 없어요.'));
    } else {
      const cols = element('div','row cols','');
      for (const name of ['기업명','전형',i===3?'결과':'일정','준비 메모','관리']) {
        cols.append(element('span','',name));
      }
      section.append(cols, ...items.map(item => renderRow(item,i)));
    }
    $('lists').append(section);
  });
}

// 등록과 수정에서 동일한 양식을 사용한다.
function syncSchedule() {
  const closed = $('result').value !== '진행 중';
  $('unknown').disabled = closed;
  $('day').disabled = $('hour').disabled = closed || $('unknown').checked;
  $('whenError').textContent = '';
}
function clearErrors() {
  for (const id of ['companyError','stageError','whenError','saveError']) $(id).textContent = '';
}
function openForm(item = null) {
  editing = item?.id ?? null;
  $('entry').reset();
  clearErrors();
  $('formTitle').textContent = item ? '지원 정보 수정' : '지원 등록';
  $('save').textContent = item ? '변경 저장' : '등록';
  if (item) {
    for (const id of ['company','stage','result','memo']) $(id).value = item[id];
    $('unknown').checked = !item.when && item.result === '진행 중';
    $('day').value = item.when.slice(0,10);
    $('hour').value = item.when.slice(11);
  }
  syncSchedule();
  $('editor').showModal();
  $('company').focus();
}
$('add').onclick = () => openForm();
$('unknown').onchange = syncSchedule;
$('result').onchange = syncSchedule;
document.querySelectorAll('.cancel').forEach(btn => btn.onclick = () => btn.closest('dialog').close());
$('entry').onsubmit = event => {
  event.preventDefault();
  clearErrors();
  const company = $('company').value.trim();
  const stage = $('stage').value;
  const result = $('result').value;
  const memo = $('memo').value.trim();
  const when = $('day').disabled ? '' : $('day').value + 'T' + $('hour').value;
  let firstError;
  if (!company) {
    $('companyError').textContent = '기업명을 입력해 주세요.';
    firstError = $('company');
  }
  if (!stage) {
    $('stageError').textContent = '전형을 선택해 주세요.';
    firstError ||= $('stage');
  }
  if (when && (!$('day').value || !$('hour').value || !$('day').validity.valid || !$('hour').validity.valid)) {
    $('whenError').textContent = '날짜와 시간을 모두 입력하거나 일정 미정을 선택해 주세요.';
    firstError ||= !$('day').value || !$('day').validity.valid ? $('day') : $('hour');
  }
  if (firstError) { firstError.focus(); return; }
  const id = editing ?? records.reduce((max, r) => Math.max(max,r.id),0) + 1;
  const row = {id, company, stage, result, when, memo, updated:Date.now()};
  const next = editing === null ? [...records,row] : records.map(r => r.id === editing ? row : r);
  commit(next,'editor','saveError', editing === null ? '지원 내역을 등록했어요' : '변경 내용을 저장했어요');
};
$('remove').onclick = () => commit(records.filter(r => r.id !== deleting),'confirm','deleteError','지원 내역을 삭제했어요');
loadRecords();
let currentMinute = Math.floor(Date.now()/60000);
setInterval(() => {
  const minute = Math.floor(Date.now()/60000);
  if (minute !== currentMinute && !$('add').disabled) {
    currentMinute = minute;
    render();
  }
},1000);
window.addEventListener('storage', e => {
  if ((e.key === key || e.key === null) && !document.querySelector('dialog[open]')) loadRecords();
});

// 잘못된 값을 고치면 고친 항목의 안내만 즉시 지운다.
$('company').oninput = () => {
  if ($('company').value.trim()) $('companyError').textContent = '';
};
$('stage').onchange = () => {
  if ($('stage').value) $('stageError').textContent = '';
};
$('day').oninput = $('hour').oninput = () => {
  if ($('day').value && $('hour').value && $('day').validity.valid && $('hour').validity.valid) {
    $('whenError').textContent = '';
  }
};
