// Desk 「시간표」 — 한 주 격자와, 그 옆에서 반을 고치는 칸.
// 반(이름 · 색 · 강의실 · 교재 · 수업 시간 · 메모)은 여기서만 고친다. 자료는 desk/academy/classes/{id}(assets/desk-classes.mjs 머리말).
// 겉모습은 design-system/desk.css 의 .wk-* · .ce-* 에 있다.
import { DAY_KO, WEEK_ORDER, COLOR_NAMES, classList, slotList, slotSummary, academyOn, hourRange, layoutDay, mondayOf, weekLoad, fmtMin, fmtDur } from './desk-classes.mjs?v=27ec315d';

const pad = n => String(n).padStart(2, '0');
const hhmm = m => fmtMin(m).padStart(5, '0');

/** 한 주 격자 HTML — 월~일, 수업은 시각에 맞춘 칸. open 은 지금 고치고 있는 반 */
export function gridHTML({ classes, now = new Date(), open = null, esc = s => s }) {
  const mon = mondayOf(now);
  const dates = WEEK_ORDER.map((_, i) => new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + i));
  const days = dates.map(d => layoutDay(academyOn(classes, d).sort((a, b) => a.start - b.start || a.end - b.end)));
  const { from, to } = hourRange(days);
  const span = (to - from) * 60, mins = now.getHours() * 60 + now.getMinutes();
  const pct = m => ((m - from * 60) / span * 100).toFixed(3);
  const todayIdx = dates.findIndex(d => d.toDateString() === now.toDateString());
  let head = '<div class="wk-corner"></div>';
  dates.forEach((d, i) => { head += `<div class="wk-dh${i === todayIdx ? ' today' : ''}${d.getDay() === 0 ? ' sun' : ''}"><span>${DAY_KO[d.getDay()]}</span><b>${d.getDate()}</b></div>`; });
  let gutter = '', lines = '';
  for (let h = from; h <= to; h++) { gutter += `<span style="top:${pct(h * 60)}%">${h}:00</span>`; lines += `<i style="top:${pct(h * 60)}%"></i>`; }
  let cols = '';
  days.forEach((list, i) => {
    let blocks = '';
    for (const s of list) {
      const w = 100 / s.lanes, cur = i === todayIdx && mins >= s.start && mins < s.end;
      const style = `top:${pct(s.start)}%;height:${((s.end - s.start) / span * 100).toFixed(3)}%;left:${(s.lane * w).toFixed(2)}%;width:${w.toFixed(2)}%;--c:var(--cls-${s.color % 8})`;
      blocks += `<button class="wk-b${cur ? ' cur' : ''}${s.end - s.start < 70 ? ' short' : ''}${s.classId === open ? ' sel' : ''}" style="${style}" data-class="${esc(s.classId)}" title="${esc(s.name)} ${fmtMin(s.start)}~${fmtMin(s.end)}">` +
        `<b>${esc(s.name)}</b><span>${fmtMin(s.start)}~${fmtMin(s.end)}${s.place ? `, ${esc(s.place)}` : ''}</span></button>`;
    }
    const nowLine = i === todayIdx && mins >= from * 60 && mins <= to * 60 ? `<em class="wk-now" style="top:${pct(mins)}%"></em>` : '';
    cols += `<div class="wk-col${i === todayIdx ? ' today' : ''}">${blocks}${nowLine}</div>`;
  });
  return `<div class="wk-head">${head}</div><div class="wk-body" style="--wk-hours:${to - from}"><div class="wk-gutter">${gutter}</div><div class="wk-cols"><div class="wk-lines">${lines}</div>${cols}</div></div>`;
}

/**
 * 시간표 화면 — root 안의 [data-wk="legend"] · [data-wk="grid"] · [data-wk="editor"] 를 채운다.
 * deps: db, ref, set, update, remove, push, escapeHTML, showUndo, classes()
 */
export function mountWeek(root, deps) {
  const { db, ref, set, update, remove, push, escapeHTML: esc, showUndo } = deps;
  const legend = root.querySelector('[data-wk="legend"]'), grid = root.querySelector('[data-wk="grid"]'), editor = root.querySelector('[data-wk="editor"]');
  let current = null, paneFor = null;
  const base = id => `desk/academy/classes/${id}`;

  function renderLegend() {
    const items = classList(deps.classes());
    legend.innerHTML = items.map(c =>
      `<button class="wk-cls${c.id === current ? ' on' : ''}" data-class="${esc(c.id)}" style="--c:var(--cls-${c.color % 8})"><i></i><b>${esc(c.name || '이름 없는 반')}</b><span>${esc(slotSummary(c))}</span></button>`).join('');
    legend.hidden = !items.length;
  }
  function renderGrid() {
    const has = classList(deps.classes()).some(c => slotList(c).length);
    grid.innerHTML = has ? gridHTML({ classes: deps.classes(), open: current, esc })
      : `<div class="wk-empty"><b>아직 시간표가 비어 있습니다.</b><p>「반 추가」로 맡은 반과 수업 시간을 넣으면 한 주 시간표와 오늘 화면에 수업이 나옵니다.</p></div>`;
  }
  function slotRow(s) {
    return `<div class="ce-slot" data-slot="${esc(s.id)}"><select class="fld" data-f="day" aria-label="요일">${WEEK_ORDER.map(d => `<option value="${d}"${d === Number(s.day) ? ' selected' : ''}>${DAY_KO[d]}요일</option>`).join('')}</select>` +
      `<input class="fld" type="time" data-f="start" value="${esc(s.start || '')}" aria-label="시작"><em>~</em><input class="fld" type="time" data-f="end" value="${esc(s.end || '')}" aria-label="끝">` +
      `<button class="x" data-a="delslot" title="이 시간 지우기" aria-label="이 시간 지우기"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg></button></div>`;
  }
  function renderEditor(force) {
    const c = current && deps.classes()?.[current];
    root.classList.toggle('editing', !!c);
    editor.hidden = !c;
    if (!c) { paneFor = null; editor.replaceChildren(); return; }
    // 글자를 치는 중에는 통째로 다시 그리지 않는다(자기 저장이 돌아와 입력을 덮지 않게)
    if (!force && paneFor === current && editor.contains(document.activeElement) && document.activeElement.matches('input, textarea, select')) return;
    paneFor = current;
    const slots = Object.entries(c.slots || {}).map(([id, s]) => ({ id, ...s })).sort((a, b) => WEEK_ORDER.indexOf(Number(a.day)) - WEEK_ORDER.indexOf(Number(b.day)) || String(a.start).localeCompare(String(b.start)));
    const load = weekLoad({ x: c });
    editor.style.setProperty('--c', `var(--cls-${(Number(c.color) || 0) % 8})`);
    editor.innerHTML =
      `<div class="ce-top"><input class="ce-name" data-f="name" value="${esc(c.name || '')}" placeholder="반 이름" maxlength="30" aria-label="반 이름"><button class="btn-sub" data-a="close">닫기</button></div>` +
      `<div class="ce-colors" role="group" aria-label="색">${COLOR_NAMES.map((n, i) => `<button data-color="${i}" class="${i === (Number(c.color) || 0) % 8 ? 'on' : ''}" style="--c:var(--cls-${i})" title="${n}" aria-label="${n}"></button>`).join('')}</div>` +
      `<div class="ce-sec"><h3>수업 시간<small>${load.count ? `주 ${load.count}회, ${fmtDur(load.min)}` : ''}</small></h3><div class="ce-slots">${slots.map(slotRow).join('')}</div><button class="btn-sub" data-a="addslot">시간 추가</button></div>` +
      `<div class="ce-sec ce-meta"><label for="ceP">강의실</label><input class="fld" id="ceP" data-f="place" value="${esc(c.place || '')}" maxlength="30" placeholder="예: 301호">` +
      `<label for="ceB">교재</label><input class="fld" id="ceB" data-f="book" value="${esc(c.book || '')}" maxlength="60" placeholder="쓰는 교재 이름"></div>` +
      `<div class="ce-sec"><h3><label for="ceM">메모</label></h3><textarea class="fld ce-memo" id="ceM" data-f="memo" maxlength="2000" placeholder="반 분위기, 다음에 챙길 것">${esc(c.memo || '')}</textarea></div>` +
      `<button class="ce-del" data-a="delclass">이 반 지우기</button>`;
  }
  function renderAll(force) { renderLegend(); renderGrid(); renderEditor(force); }
  function open(id) { current = id; renderAll(true); }

  root.addEventListener('click', async e => {
    const col = e.target.closest('[data-color]');
    if (col && current) { await update(ref(db, base(current)), { color: Number(col.dataset.color) }); renderAll(true); return; }
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (!a) { const cb = e.target.closest('[data-class]'); if (cb) open(cb.dataset.class === current ? null : cb.dataset.class); return; }
    if (a === 'new') {
      const n = classList(deps.classes()).length;
      const r = push(ref(db, 'desk/academy/classes'));
      await set(ref(db, base(r.key)), { name: '', color: n % 8, createdAt: Date.now(), slots: { s1: { day: new Date().getDay(), start: '18:00', end: '19:50' } } });
      open(r.key); editor.querySelector('[data-f="name"]')?.focus();
    } else if (a === 'close') open(null);
    else if (!current) return;
    else if (a === 'addslot') {
      const last = slotList(deps.classes()[current]).at(-1);
      await push(ref(db, `${base(current)}/slots`), { day: last ? last.day : 1, start: last ? hhmm(last.start) : '18:00', end: last ? hhmm(last.end) : '19:50' });
      renderAll(true);
    } else if (a === 'delslot') {
      const id = e.target.closest('[data-slot]').dataset.slot, old = deps.classes()[current]?.slots?.[id], cid = current;
      await remove(ref(db, `${base(cid)}/slots/${id}`));
      if (old) showUndo('수업 시간을 지웠습니다', () => set(ref(db, `${base(cid)}/slots/${id}`), old));
      renderAll(true);
    } else if (a === 'delclass') {
      const cid = current, old = deps.classes()[cid];
      current = null;
      await remove(ref(db, base(cid)));
      showUndo(`「${old?.name || '이름 없는 반'}」을 지웠습니다`, () => set(ref(db, base(cid)), old));
      renderAll(true);
    }
  });
  // 글자 칸은 손을 뗄 때 저장
  root.addEventListener('change', async e => {
    if (!current || !editor.contains(e.target)) return;
    const slot = e.target.closest('[data-slot]'), f = e.target.dataset.f; if (!f) return;
    if (slot) { await update(ref(db, `${base(current)}/slots/${slot.dataset.slot}`), { [f]: f === 'day' ? Number(e.target.value) : e.target.value }); return; }
    await update(ref(db, base(current)), { [f]: e.target.value.trim() });
  });
  root.addEventListener('keydown', e => {
    if (e.key === 'Enter' && !e.isComposing && e.target.matches('.ce input[data-f]')) e.target.blur();
    if (e.key === 'Escape' && current && editor.contains(e.target)) open(null);
  });

  return {
    render() { if (current && !deps.classes()?.[current]) current = null; renderAll(false); },
    open(id) { if (deps.classes()?.[id]) open(id); },
    reset() { current = null; paneFor = null; legend.replaceChildren(); grid.replaceChildren(); editor.replaceChildren(); editor.hidden = true; root.classList.remove('editing'); }
  };
}
