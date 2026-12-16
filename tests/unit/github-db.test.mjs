import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseCSVContent,
  serializeCsvCell,
  normalizeFeedbackStatus,
  ensurePatientFeeHeaders,
  buildPatientCsvRow,
  mergePatientCsvRowByHeader,
  PATIENT_FEE_COUNT
} from '../../lib/github-db.js';

test('parseCSVContent handles quoted commas, doubled quotes, and CRLF newlines', () => {
  const csv = 'id,name,notes\r\n"101","Mrs. Uma, Padur","""Ars Alb 30""\nFollow up"\r\n102,Mr. Raj,Puls 200';
  const rows = parseCSVContent(csv);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[1], ['101', 'Mrs. Uma, Padur', '"Ars Alb 30"\nFollow up']);
  assert.deepEqual(rows[2], ['102', 'Mr. Raj', 'Puls 200']);
});

test('serializeCsvCell neutralizes CSV formula injection while allowing negative numbers', () => {
  assert.equal(serializeCsvCell('=CMD()', { neutralizeFormula: true }), "'=CMD()");
  assert.equal(serializeCsvCell('+123', { neutralizeFormula: true }), "'+123");
  assert.equal(serializeCsvCell('-50', { neutralizeFormula: true }), '-50');
  assert.equal(serializeCsvCell('Padur, Chennai'), '"Padur, Chennai"');
});

test('normalizeFeedbackStatus canonicalizes all valid variants safely', () => {
  assert.equal(normalizeFeedbackStatus('improved'), 'Improved');
  assert.equal(normalizeFeedbackStatus('NOT_IMPROVED'), 'Not Improved');
  assert.equal(normalizeFeedbackStatus('not-improved'), 'Not Improved');
  assert.equal(normalizeFeedbackStatus(''), 'Unknown');
  assert.equal(normalizeFeedbackStatus('other'), 'Unknown');
});

test('ensurePatientFeeHeaders upgrades legacy CSV headers to Fees1..Fees12 + clinical columns', () => {
  const rows = [
    ['Patient ID', 'Date', 'Patient Name', 'Fees1'],
    ['261201', '16/12/26', 'Mrs. Kavitha R', '700']
  ];
  const upgraded = ensurePatientFeeHeaders(rows);
  assert.equal(upgraded[0].includes(`Fees${PATIENT_FEE_COUNT}`), true);
  assert.equal(upgraded[0].includes('Feedback Status'), true);
  assert.equal(upgraded[0].includes('Next Follow-Up'), true);
  assert.equal(upgraded[0].includes('Constitutional'), true);
  assert.equal(upgraded[1].length, upgraded[0].length);
});

test('buildPatientCsvRow emits 28 aligned columns with fee slots 1-12 and metadata', () => {
  const row = buildPatientCsvRow('261205', {
    date: '16/12/26',
    name: 'Test Patient',
    age: '30',
    gender: 'F',
    occup: 'Teacher',
    city: 'Chennai',
    diagnosis: 'Migraine',
    notes: 'Bell 200',
    followUp: 'Improved',
    fees1: '700',
    fees2: '500',
    feedbackStatus: 'Improved',
    phone: '9876543210',
    nextFollowUp: '23/12/26',
    paymentModes: '1:UPI|2:Cash'
  });
  // 10 base + 12 fees + 1 feedback + 5 extra metadata = 28
  assert.equal(row.length, 28);
  assert.equal(row[0], '261205');
  assert.equal(row[10], '700');
  assert.equal(row[11], '500');
  assert.equal(row[22], 'Improved');
  assert.equal(row[23], '9876543210');
});

test('mergePatientCsvRowByHeader preserves omitted clinical fields and respects non-standard column order', () => {
  const customHeader = [
    'Patient ID', 'Date', 'Patient Name', 'Age', 'Gender', 'Occupation', 'City',
    'Diagnosis', 'Treatment Notes', 'FollowUp Notes',
    'Fees1', 'Fees2', 'Feedback Status', 'Fees9', 'Phone', 'Next Follow-Up', 'Dispatch Info', 'Payment Modes', 'Constitutional'
  ];
  const existingRow = [
    '261201', '16/12/26', 'Mrs. Kavitha R', '32', 'F', 'Teacher', 'Padur',
    'PCOD', 'Puls 200', '[16/12/26] Visit',
    '700', '500', 'Unknown', '', '9876543210', '23/12/26', '{"mode":"courier"}', '1:UPI|2:Cash', '{"thermal":"Hot"}'
  ];
  // Partial payload only changing Feedback Status
  const merged = mergePatientCsvRowByHeader(customHeader, existingRow, '261201', { feedbackStatus: 'Improved' });
  assert.equal(merged[12], 'Improved');
  assert.equal(merged[10], '700');
  assert.equal(merged[14], '9876543210');
  assert.equal(merged[15], '23/12/26');
  assert.equal(merged[16], '{"mode":"courier"}');
  assert.equal(merged[17], '1:UPI|2:Cash');
  assert.equal(merged[18], '{"thermal":"Hot"}');
});
