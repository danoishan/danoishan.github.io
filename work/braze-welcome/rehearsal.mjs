// Synthetic exports for the same closed test cohort, before and after the routing fix.
export const cutoverAt = '2026-11-10T10:00:00Z';

export const enrolments = [
  { id: 'E-101', joinedAt: '2026-11-10T09:58:00Z', emailOptedIn: true, loyaltySubscribed: true },
  { id: 'E-102', joinedAt: '2026-11-10T09:59:00Z', emailOptedIn: true, loyaltySubscribed: true },
  { id: 'E-103', joinedAt: '2026-11-10T10:00:00Z', emailOptedIn: true, loyaltySubscribed: true },
  { id: 'E-104', joinedAt: '2026-11-10T10:01:00Z', emailOptedIn: true, loyaltySubscribed: true },
  { id: 'E-105', joinedAt: '2026-11-10T10:03:00Z', emailOptedIn: true, loyaltySubscribed: false },
];

export const sendLogs = {
  first: [
    { enrolmentId: 'E-101', platform: 'SFMC', sendId: 'sf-01' },
    { enrolmentId: 'E-102', platform: 'SFMC', sendId: 'sf-02' },
    { enrolmentId: 'E-102', platform: 'Braze', sendId: 'bz-01' },
    { enrolmentId: 'E-104', platform: 'Braze', sendId: 'bz-02' },
  ],
  corrected: [
    { enrolmentId: 'E-101', platform: 'SFMC', sendId: 'sf-11' },
    { enrolmentId: 'E-102', platform: 'SFMC', sendId: 'sf-12' },
    { enrolmentId: 'E-103', platform: 'Braze', sendId: 'bz-11' },
    { enrolmentId: 'E-104', platform: 'Braze', sendId: 'bz-12' },
  ],
};

function expectedSender(enrolment, boundary) {
  const joined = Date.parse(enrolment.joinedAt);
  if (!Number.isFinite(joined)) throw new Error('An enrolment needs a source timestamp.');
  if (enrolment.emailOptedIn !== true || enrolment.loyaltySubscribed !== true) return null;
  return joined < boundary ? 'SFMC' : 'Braze';
}

function finding(row) {
  if (!row.joinedAt) return 'Unknown enrolment';
  if (row.expected === null) return row.logged.length ? 'Consent breach' : 'Suppressed';
  if (row.logged.length === 0) return 'Missing';
  if (row.logged.length > 1) return 'Duplicate';
  return row.logged[0] === row.expected ? 'Matched' : 'Wrong sender';
}

export function reconcileWelcomes(source, log, cutoff) {
  const boundary = Date.parse(cutoff);
  if (!Number.isFinite(boundary)) throw new Error('A valid cutover time is required.');
  const records = new Map();
  for (const member of source) {
    if (!member.id || records.has(member.id)) throw new Error('Enrolment IDs must be unique.');
    records.set(member.id, {
      id: member.id,
      joinedAt: member.joinedAt,
      expected: expectedSender(member, boundary),
      logged: [],
    });
  }

  // Re-reading the same send receipt in an export does not create a second dispatch.
  const receipts = new Map();
  for (const send of log) {
    if (!send.enrolmentId || !send.sendId || !['SFMC', 'Braze'].includes(send.platform)) {
      throw new Error('Each receipt needs an enrolment, platform and send ID.');
    }
    const key = JSON.stringify([send.platform, send.sendId]);
    if (receipts.has(key)) {
      if (receipts.get(key) !== send.enrolmentId) throw new Error('A receipt points to two enrolments.');
      continue;
    }
    receipts.set(key, send.enrolmentId);
    if (!records.has(send.enrolmentId)) {
      records.set(send.enrolmentId, { id: send.enrolmentId, joinedAt: null, expected: null, logged: [] });
    }
    records.get(send.enrolmentId).logged.push(send.platform);
  }

  const rows = Array.from(records.values(), row => {
    const result = finding(row);
    return { ...row, finding: result, needsReview: result !== 'Matched' && result !== 'Suppressed' };
  });
  const expectedCount = rows.filter(row => row.expected !== null).length;
  const issues = rows.filter(row => row.needsReview).length;
  return { rows, expectedCount, loggedCount: receipts.size, issues, passed: expectedCount > 0 && issues === 0 };
}
