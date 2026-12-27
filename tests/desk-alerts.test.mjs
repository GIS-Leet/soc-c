import test from 'node:test';
import assert from 'node:assert/strict';
import { splitTime, alertPlan, dueAlerts, WINDOW } from '../assets/desk-alerts.mjs';

const START = { 1: 500, 2: 560, 3: 620 };
test('splitTime: 24시간·오전/오후 표기, 시각 없으면 null', () => {
  assert.deepEqual(splitTime('14:00 학년 협의회'), { minutes: 840, title: '학년 협의회' });
  assert.deepEqual(splitTime('오후 2시 30분 상담'), { minutes: 870, title: '상담' });
  assert.deepEqual(splitTime('오전 12시 점검'), { minutes: 0, title: '점검' });
  assert.deepEqual(splitTime('교과협의회'), { minutes: null, title: '교과협의회' });
  assert.equal(splitTime('25:00 x').minutes, null);
});

test('alertPlan: 수업 2분 전(무음)·일정 10분 전·아침 7시·일요일 20시 — 켠 것만', () => {
  const thu = new Date(2026, 9, 1, 6, 0);
  const items = alertPlan({ now: thu, table: { thu: { 2: '103 통사2C' } }, start: START, calendar: { '2026-10-01': { e1: { text: '15:30 학부모 상담' }, e2: { text: '수행평가 마감' } } }, prefs: { cls: true, event: true, weekly: true }, weeklyLine: 'x' });
  assert.deepEqual(items.map(i => [i.id, new Date(i.fire).getHours() * 60 + new Date(i.fire).getMinutes()]),
    [['event-day-2026-10-01', 420], ['class-2026-10-01-2', 558], ['event-2026-10-01-e1', 920]]);
  assert.equal(items[1].silent, true); assert.equal(items[1].body, '2교시 9:20 · 103 통사2C');
  assert.match(items[0].body, /15:30 학부모 상담\n수행평가 마감/);
  assert.equal(alertPlan({ now: thu, table: { thu: { 2: 'x' } }, start: START, prefs: {} }).length, 0);
  const sun = alertPlan({ now: new Date(2026, 9, 4, 9), prefs: { weekly: true }, weeklyLine: '2일 · 90분' });
  assert.deepEqual(sun.map(i => i.id), ['weekly-2026-10-04']);
});

test('dueAlerts: 시각이 지났고 3분 안, 아직 안 울린 것만', () => {
  const now = 1_000_000_000;
  const items = [{ id: 'a', fire: now - 1000 }, { id: 'b', fire: now - WINDOW - 1 }, { id: 'c', fire: now + 1000 }, { id: 'd', fire: now - 5 }];
  assert.deepEqual(dueAlerts(items, { d: 1 }, now).map(i => i.id), ['a']);
});

test('학원 반 수업은 10분 전에 울리고, 수업 알림을 끄면 울리지 않는다', () => {
  const now = new Date(2026, 11, 8, 9, 0);   // 화요일
  const sessions = [{ id: 'a:x', start: 18 * 60, name: '고1 통사 A', place: '본관 301' }, { id: 'bad', start: NaN, name: 'x' }];
  const on = alertPlan({ sessions, prefs: { cls: true }, now });
  assert.equal(on.length, 1);
  assert.equal(on[0].id, 'lesson-2026-12-08-a:x');
  assert.equal(new Date(on[0].fire).getHours() * 60 + new Date(on[0].fire).getMinutes(), 17 * 60 + 50);
  assert.equal(on[0].body, '18:00 고1 통사 A (본관 301)');
  assert.equal(alertPlan({ sessions, prefs: { event: true }, now }).length, 0);
});
