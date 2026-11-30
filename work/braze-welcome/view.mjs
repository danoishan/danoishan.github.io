import { cutoverAt, enrolments, reconcileWelcomes, sendLogs } from './rehearsal.mjs';

const tool = document.getElementById('rehearsal-tool');
const picker = tool.querySelector('fieldset');
const summary = document.getElementById('rehearsal-summary');
const tableBody = tool.querySelector('tbody');

function resultRow(record) {
  const row = document.createElement('tr');
  const member = document.createElement('th');
  member.scope = 'row';
  member.textContent = record.id;
  if (record.joinedAt) {
    const time = document.createElement('time');
    time.dateTime = record.joinedAt;
    time.textContent = new Date(record.joinedAt).toISOString().slice(11, 16);
    member.append(time);
  }
  row.append(member);
  for (const value of [record.expected || 'None', record.logged.join(' + ') || 'None', record.finding]) {
    const cell = row.insertCell();
    cell.textContent = value;
  }
  if (record.needsReview) row.className = 'needs-review';
  return row;
}

function renderRun() {
  const selected = picker.querySelector('input:checked').value;
  const run = reconcileWelcomes(enrolments, sendLogs[selected], cutoverAt);
  const verdict = document.createElement('strong');
  verdict.textContent = run.passed ? 'Reconciliation passed.' : 'Hold the pilot.';
  const outcome = run.passed ? 'Every enrolment matches the rule.' : run.issues + ' enrolments need review.';
  summary.replaceChildren(verdict, ' ' + run.expectedCount + ' welcomes expected, ' + run.loggedCount + ' sends logged. ' + outcome);
  summary.classList.toggle('needs-review', !run.passed);
  tableBody.replaceChildren(...run.rows.map(resultRow));
}

renderRun();
picker.addEventListener('change', renderRun);
document.getElementById('recorded-rehearsal').hidden = true;
tool.hidden = false;
