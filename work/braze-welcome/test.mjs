import test from 'node:test';
import assert from 'node:assert/strict';
import { cutoverAt, enrolments, reconcileWelcomes, sendLogs } from './rehearsal.mjs';

test('equal aggregate counts hide a double send and a missed enrolment', () => {
  const result = reconcileWelcomes(enrolments, sendLogs.first, cutoverAt);
  assert.equal(result.expectedCount, 4);
  assert.equal(result.loggedCount, 4);
  assert.equal(result.issues, 2);
  assert.equal(result.passed, false);
  assert.deepEqual(result.rows.map(row => row.finding), ['Matched', 'Duplicate', 'Missing', 'Matched', 'Suppressed']);
});

test('the corrected exports assign the boundary to Braze and respect the loyalty opt-out', () => {
  const result = reconcileWelcomes(enrolments, sendLogs.corrected, cutoverAt);
  assert.deepEqual(result.rows.map(row => row.expected), ['SFMC', 'SFMC', 'Braze', 'Braze', null]);
  assert.equal(result.loggedCount, 4);
  assert.equal(result.passed, true);
});

test('a repeated export row counts once, but a second send on the same platform counts twice', () => {
  const receipt = sendLogs.corrected[0];
  const replay = [...sendLogs.corrected, receipt];
  assert.equal(reconcileWelcomes(enrolments, replay, cutoverAt).passed, true);
  const duplicate = reconcileWelcomes(enrolments, [...replay, { ...receipt, sendId: 'another' }], cutoverAt);
  assert.equal(duplicate.loggedCount, 5);
  assert.equal(duplicate.rows[0].finding, 'Duplicate');
});

test('wrong-platform, unmatched and unconsented sends each block release', () => {
  const source = enrolments.map(row => row.id === 'E-104' ? { ...row, emailOptedIn: false } : row);
  const log = sendLogs.corrected.map(row => row.enrolmentId === 'E-103' ? { ...row, platform: 'SFMC' } : row);
  log.push({ enrolmentId: 'E-999', platform: 'Braze', sendId: 'unknown' });
  const result = reconcileWelcomes(source, log, cutoverAt);
  assert.deepEqual(result.rows.slice(2).map(row => row.finding), ['Wrong sender', 'Consent breach', 'Suppressed', 'Unknown enrolment']);
  assert.equal(result.issues, 3);
  assert.equal(result.passed, false);
});

test('a send receipt with conflicting enrolment IDs cannot be silently discarded', () => {
  const receipt = sendLogs.first[0];
  assert.throws(() => reconcileWelcomes(enrolments, [receipt, { ...receipt, enrolmentId: 'E-103' }], cutoverAt), /two enrolments/);
});

test('an empty rehearsal cannot establish a successful handoff', () => {
  assert.equal(reconcileWelcomes([], [], cutoverAt).passed, false);
});
