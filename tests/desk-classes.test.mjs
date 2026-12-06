import test from 'node:test';
import assert from 'node:assert/strict';
import { toMin, fmtMin, fmtDur, classList, slotList, slotSummary, academyOn, schoolOn, sessionsOn, nowNext, weekLoad, hourRange, layoutDay, mondayOf, logList, weekHTML } from '../assets/desk-classes.mjs';

const classes = {
  a: { name: '고1 통사 A', color: 0, place: '301', createdAt: 1, slots: { x: { day: 2, start: '18:00', end: '19:50' }, y: { day: 5, start: '18:00', end: '19:50' } } },
  b: { name: '주말반', color: 3, createdAt: 2, slots: { x: { day: 6, start: '14:00', end: '17:00' }, y: { day: 0, start: '10:00', end: '12:30' }, bad: { day: 1, start: '25:00', end: '9:00' } } },
};
const table = { tue: { 2: '103 통사2C', 5: '107 통사2C' } };
const starts = { 1: 500, 2: 560, 5: 790 };
const tue = new Date(2026, 11, 8, 18, 30);   // 2026-12-08 화요일

test('시각을 분으로 바꾸고 틀린 꼴은 버린다', () => {
  assert.equal(toMin('18:30'), 1110);
  assert.equal(toMin('9:05'), 545);
  assert.equal(toMin('24:00'), 1440);
  assert.equal(toMin('24:10'), null);
  assert.equal(toMin('18:60'), null);
  assert.equal(toMin(''), null);
  assert.equal(fmtMin(545), '9:05');
  assert.equal(fmtDur(150), '2시간 30분');
  assert.equal(fmtDur(120), '2시간');
  assert.equal(fmtDur(50), '50분');
});

test('반 목록은 만든 순서, 수업 시간은 월요일부터', () => {
  assert.deepEqual(classList(classes).map(c => c.id), ['a', 'b']);
  assert.deepEqual(slotList(classes.b).map(s => s.day), [6, 0]);   // 틀린 칸은 빠지고 토 → 일
  assert.equal(slotSummary(classes.a), '화, 금 18:00');
  assert.equal(slotSummary(classes.b), '토 14:00, 일 10:00');
  assert.equal(slotSummary({}), '시간 미정');
});

test('그날 수업은 학교와 학원을 시각 순으로 합친다', () => {
  assert.deepEqual(academyOn(classes, tue).map(s => s.name), ['고1 통사 A']);
  assert.deepEqual(schoolOn(table, starts, 50, tue).map(s => [s.period, s.start, s.end]), [[2, 560, 610], [5, 790, 840]]);
  const all = sessionsOn({ classes, table, starts, len: 50 }, tue);
  assert.deepEqual(all.map(s => s.name), ['103 통사2C', '107 통사2C', '고1 통사 A']);
  assert.equal(schoolOn(table, starts, 50, new Date(2026, 11, 12)).length, 0);   // 토요일에는 학교 수업이 없다
  const nn = nowNext(all, 18 * 60 + 30);
  assert.equal(nn.now.name, '고1 통사 A');
  assert.equal(nn.next, null);
  assert.equal(nowNext(all, 600).next.name, '107 통사2C');
});

test('한 주 수업량과 시간표 범위', () => {
  assert.deepEqual(weekLoad(classes), { count: 4, min: 110 + 110 + 180 + 150 });
  assert.deepEqual(hourRange([]), { from: 9, to: 18 });
  assert.deepEqual(hourRange([[{ start: 560, end: 610 }], [{ start: 1080, end: 1190 }]]), { from: 9, to: 20 });
  assert.deepEqual(hourRange([[{ start: 600, end: 650 }]]), { from: 10, to: 14 });   // 너무 좁으면 네 시간은 보여 준다
});

test('겹치는 수업은 옆으로 나눈다', () => {
  const out = layoutDay([{ start: 600, end: 700 }, { start: 650, end: 720 }, { start: 720, end: 780 }]);
  assert.deepEqual(out.map(s => [s.lane, s.lanes]), [[0, 2], [1, 2], [0, 1]]);
});

test('월요일 찾기와 일지 순서', () => {
  assert.equal(mondayOf(tue).getDate(), 7);
  assert.equal(mondayOf(new Date(2026, 11, 13)).getDate(), 7);   // 일요일은 그 주의 끝
  assert.deepEqual(logList({ a: { date: '2026-12-01', at: 1 }, b: { date: '2026-12-05', at: 1 }, c: { date: '2026-12-05', at: 9 } }).map(l => l.id), ['c', 'b', 'a']);
});

test('시간표 HTML은 이름을 이스케이프하고 지금 수업을 표시한다', () => {
  const esc = s => String(s).replace(/</g, '&lt;');
  const html = weekHTML({ classes: { z: { name: '<b>반', color: 1, createdAt: 1, slots: { x: { day: 2, start: '18:00', end: '19:50' } } } }, table, starts, len: 50, now: tue, esc });
  assert.ok(html.includes('&lt;b>반'));
  assert.ok(!html.includes('<b><b>반'));
  assert.ok(/wk-b cur[^>]*data-class="z"/.test(html));
  assert.ok(html.includes('wk-now'));
  assert.equal((html.match(/class="wk-dh/g) || []).length, 7);
});
