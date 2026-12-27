// Desk 학원 반 — 반마다 요일 · 시각 · 강의실 · 교재. 여기에는 계산만 있다(화면은 assets/desk-week.mjs).
// 자료: desk/academy/classes/{id} = {name, color, place, book, memo, slots: {id: {day 0~6(일~토), start 'HH:MM', end 'HH:MM'}}, createdAt}
// 2026-12-28 까지는 수업 일지(desk/academy/logs)와 학교 교시 표(desk/timetable)도 같이 그렸다. 그 자료는 서버에 남아 있고, 아래 schoolOn · logList 는 그것을 읽는 법이다.
// 학생 이름은 여기 두지 않는다.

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
