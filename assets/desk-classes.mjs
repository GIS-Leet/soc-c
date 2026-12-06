// Desk 「반」 — 학원 수업 묶음: 반마다 요일 · 시각 · 강의실 · 교재, 그리고 수업 일지(나간 곳 · 숙제).
// 학교 시간표(교시 × 월~금, desk/timetable)와 한 주 시간표에 같이 그린다.
// 자료: desk/academy/classes/{id} = {name, color, place, book, memo, slots: {id: {day 0~6(일~토), start 'HH:MM', end 'HH:MM'}}, createdAt}
//       desk/academy/logs/{반 id}/{id} = {date 'YYYY-MM-DD', done, hw, at}
// 학생 이름은 여기 두지 않는다 — 학생 기록은 암호화되는 「상담」에만 둔다.

const pad = n => String(n).padStart(2, '0');
export const DAY_KO = ['일', '월', '화', '수', '목', '금', '토'];
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];          // 화면은 월요일부터
export const COLOR_NAMES = ['청록', '주황', '파랑', '분홍', '노랑', '풀색', '보라', '갈색'];
const SCHOOL_DAYS = ['mon', 'tue', 'wed', 'thu', 'fri'];

/** 'HH:MM' → 분. 꼴이 틀리면 null */
export function toMin(t) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(t || '').trim());
  if (!m || +m[1] > 24 || +m[2] > 59) return null;
  const v = +m[1] * 60 + +m[2];
  return v > 24 * 60 ? null : v;
}
export const fmtMin = m => `${Math.floor(m / 60)}:${pad(m % 60)}`;
/** 150 → '2시간 30분' */
export function fmtDur(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return h && m ? `${h}시간 ${m}분` : h ? `${h}시간` : `${m}분`;
}

/** 반 목록 — 만든 순서 */
export function classList(classes = {}) {
  return Object.entries(classes || {}).filter(([, c]) => c && typeof c === 'object')
    .map(([id, c]) => ({ id, ...c, color: Number(c.color) || 0 }))
    .sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}
/** 반의 수업 시간 — 요일(월요일부터) · 시작 순. 시각이 틀린 칸은 뺀다 */
export function slotList(cls) {
  return Object.entries(cls?.slots || {}).map(([id, s]) => ({ id, day: Number(s?.day), start: toMin(s?.start), end: toMin(s?.end) }))
    .filter(s => s.day >= 0 && s.day <= 6 && s.start != null && s.end != null && s.end > s.start)
    .sort((a, b) => WEEK_ORDER.indexOf(a.day) - WEEK_ORDER.indexOf(b.day) || a.start - b.start);
}
/** '화 · 금 18:00' 같은 한 줄 — 시각이 요일마다 다르면 요일별로 적는다 */
export function slotSummary(cls) {
  const s = slotList(cls);
  if (!s.length) return '시간 미정';
  const same = s.every(x => x.start === s[0].start && x.end === s[0].end);
  return same ? `${s.map(x => DAY_KO[x.day]).join(', ')} ${fmtMin(s[0].start)}`
    : s.map(x => `${DAY_KO[x.day]} ${fmtMin(x.start)}`).join(', ');
}

/** 그날의 학원 수업 */
export function academyOn(classes, date) {
  const out = [];
  for (const c of classList(classes)) for (const s of slotList(c)) {
    if (s.day === date.getDay()) out.push({ id: `${c.id}:${s.id}`, classId: c.id, name: c.name || '이름 없는 반', color: c.color, place: c.place || '', start: s.start, end: s.end });
  }
  return out;
}
/** 그날의 학교 수업 — 교시 표를 시각으로 */
export function schoolOn(table, starts, len, date) {
  const di = date.getDay() - 1;
  if (di < 0 || di > 4) return [];
  return Object.entries(starts || {}).map(([p, s]) => ({ p, s, v: String(table?.[SCHOOL_DAYS[di]]?.[p] || '').trim() })).filter(x => x.v)
    .map(x => ({ id: `p${x.p}`, school: true, period: Number(x.p), name: x.v, start: x.s, end: x.s + len }));
}
/** 그날 수업 전부(학교 + 학원) — 시작 순 */
export function sessionsOn({ classes, table, starts, len = 50 }, date) {
  return [...schoolOn(table, starts, len, date), ...academyOn(classes, date)].sort((a, b) => a.start - b.start || a.end - b.end);
}
/** 지금 수업과 다음 수업 */
export function nowNext(sessions, mins) {
  return { now: sessions.find(s => mins >= s.start && mins < s.end) || null, next: sessions.find(s => s.start > mins) || null };
}
/** 한 주 수업 횟수와 시간(학원 반만) */
export function weekLoad(classes) {
  let count = 0, min = 0;
  for (const c of classList(classes)) for (const s of slotList(c)) { count++; min += s.end - s.start; }
  return { count, min };
}
/** 시간표가 보여 줄 시각 범위(시 단위) — 수업이 없으면 9~18시 */
export function hourRange(days) {
  const all = days.flat();
  if (!all.length) return { from: 9, to: 18 };
  const from = Math.floor(Math.min(...all.map(s => s.start)) / 60), to = Math.ceil(Math.max(...all.map(s => s.end)) / 60);
  return { from: Math.max(0, from), to: Math.min(24, Math.max(to, from + 4)) };
}
/** 겹치는 수업을 옆으로 나눠 놓기 — 각 수업에 lane, lanes 를 붙인다 */
export function layoutDay(sessions) {
  const out = sessions.map(s => ({ ...s }));
  let group = [], groupEnd = -1;
  const flush = () => { const n = Math.max(0, ...group.map(g => g.lane)) + 1; for (const g of group) g.lanes = n; group = []; };
  for (const s of out) {
    if (group.length && s.start >= groupEnd) flush();
    const used = new Set(group.filter(g => g.end > s.start).map(g => g.lane));
    let lane = 0; while (used.has(lane)) lane++;
    s.lane = lane; group.push(s); groupEnd = Math.max(groupEnd, s.end);
  }
  if (group.length) flush();
  return out;
}
/** 이번 주 월요일 */
export function mondayOf(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  d.setDate(d.getDate() - (d.getDay() + 6) % 7);
  return d;
}
/** 수업 일지 — 최근 것부터 */
export function logList(logs = {}) {
  return Object.entries(logs || {}).map(([id, l]) => ({ id, ...l }))
    .sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')) || (b.at || 0) - (a.at || 0));
}

/** 한 주 시간표 HTML — 월~일, 수업은 시각에 맞춘 칸 */
export function weekHTML({ classes, table, starts, len = 50, now = new Date(), esc = s => s }) {
  const mon = mondayOf(now);
  const dates = WEEK_ORDER.map((_, i) => new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i));
  const days = dates.map(d => layoutDay(sessionsOn({ classes, table, starts, len }, d)));
  const { from, to } = hourRange(days);
  const span = (to - from) * 60, mins = now.getHours() * 60 + now.getMinutes();
  const pct = m => ((m - from * 60) / span * 100).toFixed(3);
  const todayIdx = dates.findIndex(d => d.toDateString() === now.toDateString());
  let head = '<div class="wk-corner"></div>';
  dates.forEach((d, i) => { head += `<div class="wk-dh${i === todayIdx ? ' today' : ''}${d.getDay() === 0 ? ' sun' : ''}"><span>${DAY_KO[d.getDay()]}</span><b>${d.getDate()}</b></div>`; });
  let gutter = '';
  for (let h = from; h <= to; h++) gutter += `<span style="top:${pct(h * 60)}%">${h}:00</span>`;
  let lines = '';
  for (let h = from; h <= to; h++) lines += `<i style="top:${pct(h * 60)}%"></i>`;
  let cols = '';
  days.forEach((list, i) => {
    let blocks = '';
    for (const s of list) {
      const w = 100 / s.lanes, cur = i === todayIdx && mins >= s.start && mins < s.end;
      const style = `top:${pct(s.start)}%;height:${((s.end - s.start) / span * 100).toFixed(3)}%;left:${(s.lane * w).toFixed(2)}%;width:${w.toFixed(2)}%`;
      const short = s.end - s.start < 70;
      blocks += s.school
        ? `<button class="wk-b school${cur ? ' cur' : ''}${short ? ' short' : ''}" style="${style}" data-school="1" title="${s.period}교시 ${fmtMin(s.start)}"><b>${esc(s.name)}</b><span>${s.period}교시</span></button>`
        : `<button class="wk-b${cur ? ' cur' : ''}${short ? ' short' : ''}" style="${style};--c:var(--cls-${s.color % 8})" data-class="${esc(s.classId)}" title="${esc(s.name)} ${fmtMin(s.start)}~${fmtMin(s.end)}"><b>${esc(s.name)}</b><span>${fmtMin(s.start)}~${fmtMin(s.end)}${s.place ? ` ${esc(s.place)}` : ''}</span></button>`;
    }
    const nowLine = i === todayIdx && mins >= from * 60 && mins <= to * 60 ? `<em class="wk-now" style="top:${pct(mins)}%"></em>` : '';
    cols += `<div class="wk-col${i === todayIdx ? ' today' : ''}">${blocks}${nowLine}</div>`;
  });
  return `<div class="wk-head">${head}</div><div class="wk-body" style="--wk-hours:${to - from}"><div class="wk-gutter">${gutter}</div><div class="wk-cols"><div class="wk-lines">${lines}</div>${cols}</div></div>`;
}

const CSS = `
.wk { display: flex; flex-direction: column; min-width: 0; }
.wk-head, .wk-body { display: grid; grid-template-columns: 52px minmax(0, 1fr); }
.wk-head { grid-template-columns: 52px repeat(7, minmax(0, 1fr)); padding-bottom: 10px; }
.wk-dh { display: flex; align-items: baseline; justify-content: center; gap: 6px; font-size: 13px; color: var(--st-label-3); }
.wk-dh b { font-size: 15px; font-weight: 600; color: var(--st-label-2); font-variant-numeric: tabular-nums; }
.wk-dh.sun span { color: var(--st-danger-ink); }
.wk-dh.today span, .wk-dh.today b { color: var(--st-label); font-weight: 800; }
.wk-body { position: relative; height: calc(var(--wk-hours) * 54px); min-height: 320px; margin-bottom: 16px; }
.wk-gutter { position: relative; }
.wk-gutter span { position: absolute; right: 10px; transform: translateY(-50%); font-size: 11.5px; color: var(--st-label-3); font-variant-numeric: tabular-nums; }
.wk-cols { position: relative; display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); }
.wk-lines { position: absolute; inset: 0; pointer-events: none; }
.wk-lines i { position: absolute; left: 0; right: 0; height: 1px; background: var(--st-separator); }
.wk-col { position: relative; border-left: 1px solid var(--st-separator); }
.wk-col.today { background: var(--st-fill-3); }
.wk-b { position: absolute; box-sizing: border-box; display: flex; flex-direction: column; gap: 1px; align-items: flex-start; text-align: left; overflow: hidden;
  border: 0; border-radius: 6px; padding: 6px 8px; margin: 0; font: inherit; cursor: pointer; outline: 2px solid var(--st-surface); outline-offset: -1px;
  background: color-mix(in srgb, var(--c) 16%, var(--st-surface)); color: color-mix(in srgb, var(--c) 62%, var(--st-label)); transition: background 140ms; }
.wk-b:hover { background: color-mix(in srgb, var(--c) 26%, var(--st-surface)); }
.wk-b b { font-size: 13px; font-weight: 700; line-height: 1.25; word-break: keep-all; }
.wk-b span { font-size: 11.5px; line-height: 1.3; opacity: 0.85; font-variant-numeric: tabular-nums; }
.wk-b.short { flex-direction: row; gap: 6px; align-items: baseline; padding: 3px 8px; white-space: nowrap; }
.wk-b.school { --c: var(--st-label-3); background: color-mix(in srgb, var(--st-label) 7%, var(--st-surface)); color: var(--st-label-2); }
.wk-b.school:hover { background: color-mix(in srgb, var(--st-label) 12%, var(--st-surface)); }
.wk-b.cur { background: var(--c); color: var(--st-surface); }
.wk-b.school.cur { background: var(--st-label); color: var(--st-surface); }
.wk-now { position: absolute; left: 0; right: 0; height: 2px; margin-top: -1px; background: var(--st-danger-ink); pointer-events: none; }
.wk-sum { font-size: 13.5px; color: var(--st-label-2); }
.wk-empty { padding: 28px 0; font-size: 14px; color: var(--st-label-3); line-height: 1.7; }

.cl-wrap { flex: 1; min-height: 0; display: grid; grid-template-columns: 300px minmax(0, 1fr); }
.cl-rail { display: flex; flex-direction: column; min-height: 0; border-right: 1px solid var(--st-separator); }
.cl-rail-top { padding: 0 16px 12px 0; }
.cl-list { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: thin; padding-right: 12px; }
.cl-item { display: grid; grid-template-columns: 10px minmax(0, 1fr); column-gap: 10px; align-items: baseline; width: 100%; text-align: left; border: 0; background: none; cursor: pointer; font: inherit; color: inherit; padding: 9px 10px; border-radius: 6px; }
.cl-item:hover { background: var(--st-fill-3); }
.cl-item.on { background: var(--st-fill-2); }
.cl-item i { width: 10px; height: 10px; border-radius: 3px; background: var(--c); align-self: center; grid-row: 1 / 3; }
.cl-item b { font-size: 14.5px; font-weight: 600; color: var(--st-label); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.cl-item.on b { font-weight: 700; }
.cl-item span { grid-column: 2; font-size: 12.5px; color: var(--st-label-3); font-variant-numeric: tabular-nums; }
.cl-pane { min-height: 0; overflow-y: auto; scrollbar-width: thin; padding: 0 4px 40px 32px; }
.cl-pane > * { max-width: 760px; }
.cl-blank { padding: 40px 0; font-size: 14px; color: var(--st-label-3); line-height: 1.8; }
.cl-top { display: flex; align-items: center; gap: 12px; }
.cl-top input { flex: 1; min-width: 0; border: 0; background: transparent; outline: none; font: inherit; font-size: 24px; font-weight: 700; letter-spacing: -0.02em; color: var(--st-label); padding: 0; }
.cl-back { display: none; }
.cl-meta { display: grid; grid-template-columns: 68px minmax(0, 1fr); gap: 8px 12px; align-items: center; margin-top: 18px; max-width: 560px; }
.cl-meta label { font-size: 13px; color: var(--st-label-3); }
.cl-in { height: 34px; padding: 0 10px; border: 1px solid var(--st-separator-strong); border-radius: 6px; background: var(--st-surface); color: var(--st-label); font: inherit; font-size: 14px; outline: none; min-width: 0; }
.cl-in:focus { border-color: var(--st-label-2); }
.cl-colors { display: flex; gap: 6px; }
.cl-colors button { width: 22px; height: 22px; border-radius: 6px; border: 0; background: var(--c); cursor: pointer; padding: 0; }
.cl-colors button.on { box-shadow: 0 0 0 2px var(--st-surface), 0 0 0 4px var(--st-label); }
.cl-sec { margin-top: 34px; }
.cl-sec h3 { margin: 0 0 10px; font-size: 15px; font-weight: 700; color: var(--st-label); display: flex; align-items: baseline; gap: 10px; }
.cl-sec h3 small { font-size: 12.5px; font-weight: 400; color: var(--st-label-3); }
.cl-slot { display: flex; align-items: center; gap: 8px; padding: 4px 0; }
.cl-slot select.cl-in { width: 84px; padding: 0 6px; }
.cl-slot input.cl-in { width: 138px; font-variant-numeric: tabular-nums; }
.cl-slot em { font-style: normal; color: var(--st-label-3); }
.cl-x { border: 0; background: none; cursor: pointer; color: var(--st-label-3); font-size: 15px; padding: 2px 6px; border-radius: 4px; }
.cl-x:hover { color: var(--st-danger-ink); background: var(--st-fill-3); }
.cl-add { margin-top: 6px; }
.cl-logadd { display: grid; grid-template-columns: 138px minmax(0, 1.4fr) minmax(0, 1fr) auto; gap: 8px; }
.cl-log { display: grid; grid-template-columns: 86px minmax(0, 1fr) auto; column-gap: 14px; padding: 9px 0; }
.cl-logs { margin-top: 12px; }
.cl-log time { font-size: 13px; color: var(--st-label-3); font-variant-numeric: tabular-nums; padding-top: 1px; }
.cl-log p { margin: 0; font-size: 14.5px; line-height: 1.6; color: var(--st-label); word-break: keep-all; white-space: pre-wrap; }
.cl-log p + p { color: var(--st-label-2); font-size: 13.5px; margin-top: 2px; }
.cl-log p + p b { font-weight: 600; color: var(--st-label-3); margin-right: 8px; }
.cl-log .cl-x { opacity: 0; align-self: start; }
.cl-log:hover .cl-x, .cl-log:focus-within .cl-x { opacity: 1; }
.cl-memo { width: 100%; min-height: 96px; padding: 10px 12px; resize: vertical; line-height: 1.7; height: auto; box-sizing: border-box; }
.cl-del { margin-top: 36px; }
@media (hover: none) { .cl-log .cl-x { opacity: 0.5; } }
@media (max-width: 860px) {
  .wk-head, .wk-body { grid-template-columns: 34px minmax(0, 1fr); }
  .wk-head { grid-template-columns: 34px repeat(7, minmax(0, 1fr)); }
  .wk-dh { flex-direction: column; align-items: center; gap: 0; }
  .wk-gutter span { right: 4px; font-size: 10px; }
  .wk-b { padding: 3px 4px; } .wk-b b { font-size: 11px; } .wk-b span { display: none; }
  .cl-wrap { grid-template-columns: minmax(0, 1fr); }
  .cl-wrap.editing .cl-rail, .cl-wrap:not(.editing) .cl-pane { display: none; }
  .cl-rail { border-right: 0; } .cl-rail-top, .cl-list { padding-right: 0; }
  .cl-pane { padding: 0 0 40px; }
  .cl-back { display: inline-flex; }
  .cl-logadd { grid-template-columns: minmax(0, 1fr); }
  .cl-log { grid-template-columns: 74px minmax(0, 1fr) auto; }
}
`;

/**
 * 반 화면 — 왼쪽 반 목록, 오른쪽 한 반의 시간 · 교재 · 수업 일지.
 * deps: db, ref, set, update, remove, push, escapeHTML, showUndo, classes(), logs(), active()
 */
export function mountClasses(root, deps) {
  const { db, ref, set, update, remove, push, escapeHTML: esc, showUndo } = deps;
  if (!document.getElementById('cl-style')) { const st = document.createElement('style'); st.id = 'cl-style'; st.textContent = CSS; document.head.appendChild(st); }
  root.innerHTML = `<div class="cl-wrap"><aside class="cl-rail"><div class="cl-rail-top"><button class="btn-solid" data-a="new">반 추가</button></div><div class="cl-list"></div></aside><section class="cl-pane"></section></div>`;
  const wrap = root.querySelector('.cl-wrap'), listEl = root.querySelector('.cl-list'), pane = root.querySelector('.cl-pane');
  let current = null, paneFor = null;
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const base = id => `desk/academy/classes/${id}`;

  function renderList() {
    const items = classList(deps.classes());
    listEl.innerHTML = items.map(c => `<button class="cl-item${c.id === current ? ' on' : ''}" data-id="${esc(c.id)}" style="--c:var(--cls-${c.color % 8})"><i></i><b>${esc(c.name || '이름 없는 반')}</b><span>${esc(slotSummary(c))}</span></button>`).join('')
      || '<div class="cl-blank">아직 반이 없습니다.<br>「반 추가」로 맡은 반을 넣으면 한 주 시간표와 오늘 화면에 수업이 나옵니다.</div>';
  }
  function slotRow(s) {
    return `<div class="cl-slot" data-slot="${esc(s.id)}"><select class="cl-in" data-f="day" aria-label="요일">${WEEK_ORDER.map(d => `<option value="${d}"${d === Number(s.day) ? ' selected' : ''}>${DAY_KO[d]}요일</option>`).join('')}</select>` +
      `<input class="cl-in" type="time" data-f="start" value="${esc(s.start || '')}" aria-label="시작"><em>~</em><input class="cl-in" type="time" data-f="end" value="${esc(s.end || '')}" aria-label="끝">` +
      `<button class="cl-x" data-a="delslot" title="이 시간 지우기">×</button></div>`;
  }
  function renderLogs() {
    const box = pane.querySelector('.cl-logs'); if (!box) return;
    const logs = logList(deps.logs()?.[current]);
    box.innerHTML = logs.map(l => `<div class="cl-log"><time>${esc(String(l.date || '').slice(5).replace('-', '.'))} ${DAY_KO[new Date(l.date + 'T00:00:00').getDay()] || ''}</time><div><p>${esc(l.done || '')}</p>${l.hw ? `<p><b>숙제</b>${esc(l.hw)}</p>` : ''}</div><button class="cl-x" data-a="dellog" data-id="${esc(l.id)}" title="지우기">×</button></div>`).join('')
      || '<div class="cl-blank" style="padding:14px 0 0">수업이 끝나면 나간 곳과 숙제를 한 줄씩 적어 둡니다. 다음 수업 전에 오늘 화면에서 다시 보여 줍니다.</div>';
    const n = pane.querySelector('.cl-logn'); if (n) n.textContent = logs.length ? `${logs.length}회` : '';
  }
  function renderPane(force) {
    const c = current && deps.classes()?.[current];
    wrap.classList.toggle('editing', !!c);
    if (!c) { paneFor = null; pane.innerHTML = '<div class="cl-blank">왼쪽에서 반을 고르세요.</div>'; return; }
    // 글자를 치는 중에는 통째로 다시 그리지 않는다(자기 저장이 돌아와 입력을 덮지 않게)
    if (!force && paneFor === current && pane.contains(document.activeElement) && document.activeElement.matches('input, textarea, select')) { renderLogs(); return; }
    paneFor = current;
    const slots = Object.entries(c.slots || {}).map(([id, s]) => ({ id, ...s })).sort((a, b) => WEEK_ORDER.indexOf(Number(a.day)) - WEEK_ORDER.indexOf(Number(b.day)) || String(a.start).localeCompare(String(b.start)));
    const load = weekLoad({ x: c });
    pane.innerHTML =
      `<div class="cl-top"><button class="btn-sub cl-back" data-a="back">목록</button><input data-f="name" value="${esc(c.name || '')}" placeholder="반 이름" maxlength="30" aria-label="반 이름"></div>` +
      `<div class="cl-meta"><label>강의실</label><input class="cl-in" data-f="place" value="${esc(c.place || '')}" maxlength="30" placeholder="예: 본관 301">` +
      `<label>교재</label><input class="cl-in" data-f="book" value="${esc(c.book || '')}" maxlength="60" placeholder="쓰는 교재 이름">` +
      `<label>색</label><div class="cl-colors">${COLOR_NAMES.map((n, i) => `<button data-color="${i}" class="${i === (Number(c.color) || 0) % 8 ? 'on' : ''}" style="--c:var(--cls-${i})" title="${n}" aria-label="${n}"></button>`).join('')}</div></div>` +
      `<div class="cl-sec"><h3>수업 시간 <small>${load.count ? `주 ${load.count}회, ${fmtDur(load.min)}` : ''}</small></h3><div class="cl-slots">${slots.map(slotRow).join('')}</div><button class="btn-sub cl-add" data-a="addslot">시간 추가</button></div>` +
      `<div class="cl-sec"><h3>수업 일지 <small class="cl-logn"></small></h3><div class="cl-logadd"><input class="cl-in" type="date" data-l="date" value="${today()}" aria-label="날짜"><input class="cl-in" data-l="done" maxlength="200" placeholder="나간 곳"><input class="cl-in" data-l="hw" maxlength="200" placeholder="숙제"><button class="btn-solid" data-a="addlog">적기</button></div><div class="cl-logs"></div></div>` +
      `<div class="cl-sec"><h3>메모</h3><textarea class="cl-in cl-memo" data-f="memo" maxlength="2000" placeholder="반 분위기, 다음에 챙길 것">${esc(c.memo || '')}</textarea></div>` +
      `<button class="btn-sub cl-del" data-a="delclass">이 반 지우기</button>`;
    renderLogs();
  }
  function open(id) { current = id; renderList(); renderPane(true); }

  root.addEventListener('click', async e => {
    const item = e.target.closest('.cl-item'); if (item) { open(item.dataset.id); return; }
    const col = e.target.closest('[data-color]');
    if (col && current) { await update(ref(db, base(current)), { color: Number(col.dataset.color) }); renderPane(true); return; }
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    if (a === 'new') {
      const n = classList(deps.classes()).length;
      const r = push(ref(db, 'desk/academy/classes'));
      await set(ref(db, base(r.key)), { name: '', color: n % 8, createdAt: Date.now() });
      open(r.key); pane.querySelector('[data-f="name"]')?.focus();
    } else if (a === 'back') { current = null; renderList(); renderPane(true); }
    else if (!current) return;
    else if (a === 'addslot') {
      const last = slotList(deps.classes()[current]).at(-1);
      await push(ref(db, `${base(current)}/slots`), { day: last ? last.day : 1, start: last ? fmtMin(last.start).padStart(5, '0') : '18:00', end: last ? fmtMin(last.end).padStart(5, '0') : '19:50' });
      renderPane(true);
    } else if (a === 'delslot') {
      const id = e.target.closest('[data-slot]').dataset.slot, old = deps.classes()[current]?.slots?.[id], cid = current;
      await remove(ref(db, `${base(cid)}/slots/${id}`));
      if (old) showUndo('수업 시간을 지웠습니다', () => set(ref(db, `${base(cid)}/slots/${id}`), old));
      renderPane(true);
    } else if (a === 'addlog') {
      const g = k => pane.querySelector(`[data-l="${k}"]`);
      const done = g('done').value.trim(), hw = g('hw').value.trim(), date = g('date').value || today();
      if (!done && !hw) { g('done').focus(); return; }
      g('done').value = ''; g('hw').value = '';
      await push(ref(db, `desk/academy/logs/${current}`), { date, done, hw, at: Date.now() });
      renderLogs();
    } else if (a === 'dellog') {
      const id = e.target.closest('[data-id]').dataset.id, old = deps.logs()?.[current]?.[id], cid = current;
      await remove(ref(db, `desk/academy/logs/${cid}/${id}`));
      if (old) showUndo('일지를 지웠습니다', () => set(ref(db, `desk/academy/logs/${cid}/${id}`), old));
      renderLogs();
    } else if (a === 'delclass') {
      const cid = current, old = deps.classes()[cid], oldLogs = deps.logs()?.[cid] || null;
      current = null;
      await remove(ref(db, base(cid))); await remove(ref(db, `desk/academy/logs/${cid}`));
      showUndo(`「${old?.name || '이름 없는 반'}」을 지웠습니다`, async () => { await set(ref(db, base(cid)), old); if (oldLogs) await set(ref(db, `desk/academy/logs/${cid}`), oldLogs); });
      renderList(); renderPane(true);
    }
  });
  // 글자 칸은 손을 뗄 때 저장
  root.addEventListener('change', async e => {
    if (!current) return;
    const slot = e.target.closest('[data-slot]');
    if (slot && e.target.dataset.f) { const f = e.target.dataset.f; await update(ref(db, `${base(current)}/slots/${slot.dataset.slot}`), { [f]: f === 'day' ? Number(e.target.value) : e.target.value }); return; }
    const f = e.target.dataset.f;
    if (f) await update(ref(db, base(current)), { [f]: e.target.value.trim() });
  });
  root.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing) return;
    if (e.target.matches('[data-l="done"], [data-l="hw"]')) pane.querySelector('[data-a="addlog"]').click();
    else if (e.target.matches('input[data-f]')) e.target.blur();
  });

  return {
    render() {
      if (current && !deps.classes()?.[current]) current = null;
      // 넓은 화면에서는 빈 칸을 두지 않고 첫 반을 열어 둔다
      if (!current && typeof matchMedia === 'function' && matchMedia('(min-width: 861px)').matches) current = classList(deps.classes())[0]?.id || null;
      renderList(); renderPane(false);
    },
    open(id) { if (deps.classes()?.[id]) open(id); },
    reset() { current = null; paneFor = null; listEl.replaceChildren(); pane.replaceChildren(); }
  };
}

/** 한 주 시간표 틀 — el 안에 그리고, 칸을 누르면 onClass(id) / onSchool() */
export function mountWeek(el, deps) {
  if (!document.getElementById('cl-style')) { const st = document.createElement('style'); st.id = 'cl-style'; st.textContent = CSS; document.head.appendChild(st); }
  el.classList.add('wk');
  el.addEventListener('click', e => {
    const b = e.target.closest('.wk-b'); if (!b) return;
    if (b.dataset.class) deps.onClass?.(b.dataset.class); else deps.onSchool?.();
  });
  return { render() { el.innerHTML = weekHTML({ classes: deps.classes(), table: deps.table(), starts: deps.starts(), len: deps.len(), esc: deps.escapeHTML }); } };
}
