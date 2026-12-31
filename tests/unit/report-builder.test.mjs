import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parsePatientDate,
  getISTParts,
  getReportPeriod,
  sendClinicReport
} from '../../lib/report-builder.js';
import { serializeCsvRows } from '../../lib/github-db.js';
import cronBackupHandler from '../../api/cron-backup.js';

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(data) { this.body = data; return this; },
    end() { return this; }
  };
}

test('parsePatientDate supports DD/MM/YY, DD/MM/YYYY, YYYY-MM-DD and dot/dash separators', () => {
  assert.deepEqual(parsePatientDate('26/11/26'), { d: 26, m: 11, y: 2026 });
  assert.deepEqual(parsePatientDate('05-01-2026'), { d: 5, m: 1, y: 2026 });
  assert.deepEqual(parsePatientDate('2026.12.16'), { d: 16, m: 12, y: 2026 });
  assert.equal(parsePatientDate(''), null);
  assert.equal(parsePatientDate('invalid'), null);
});

test('getISTParts shifts UTC accurately to +05:30 IST calendar date', () => {
  // 2026-12-16 19:00:00 UTC is 2026-12-17 00:30:00 IST
  const sample = new Date('2026-12-16T19:00:00Z');
  const ist = getISTParts(sample);
  assert.equal(ist.y, 2026);
  assert.equal(ist.m, 12);
  assert.equal(ist.d, 17);
  assert.equal(ist.hh, 0);
  assert.equal(ist.mm, 30);
});

test('getReportPeriod computes Sunday midnight weekly range and 1st-of-month previous full month in IST', () => {
  // Sunday 2026-12-27 00:40 AM IST = 2026-12-26 19:10:00 UTC
  const sundayCron = new Date('2026-12-26T19:10:00Z');
  const weekly = getReportPeriod('weekly', sundayCron, true);
  assert.equal(weekly.startNum, 20261220);
  assert.equal(weekly.endNum, 20261226);

  // 1st Jan 2027 00:30 AM IST = 2026-12-31 19:00:00 UTC -> must summarize full Dec 2026
  const janFirstCron = new Date('2026-12-31T19:00:00Z');
  const monthly = getReportPeriod('monthly', janFirstCron, true);
  assert.equal(monthly.startNum, 20261201);
  assert.equal(monthly.endNum, 20261231);
});

test('sendClinicReport executes fetchClinicData -> parseCsvShared -> buildHtmlEmail -> mail transport', async () => {
  const prevEnv = { ...process.env };
  const prevFetch = global.fetch;

  process.env.EMAIL_USER = 'clinic@example.com';
  process.env.EMAIL_PASS = 'abcdefghijklmnop';
  process.env.GITHUB_TOKEN = 'ghp_test_token';
  process.env.DEST_EMAIL = 'dest@example.com';

  const sampleCsv = serializeCsvRows([
    ['Patient ID', 'Date', 'Patient Name', 'Age', 'Gender', 'Occupation', 'City', 'Diagnosis', 'Treatment Notes', 'FollowUp Notes', 'Fees1', 'Feedback Status'],
    ['261201', '26/12/26', 'Mrs. Uma', '25', 'F', 'Engineer', 'Padur', 'Migraine', 'Puls 200', '[26/12/26] Visit', '700', 'Improved']
  ]);

  global.fetch = async (url) => {
    if (String(url).includes('patients.csv')) {
      return new Response(JSON.stringify({ content: Buffer.from(sampleCsv, 'utf8').toString('base64') }), { status: 200 });
    }
    if (String(url).includes('medicines.json')) {
      return new Response(JSON.stringify({
        content: Buffer.from(JSON.stringify([{ id: 'MED-1', name: 'Pulsatilla', potency: '200', category: 'Dilution', quantity: 0, minStock: 1 }]), 'utf8').toString('base64')
      }), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  };

  let sentPayload = null;
  const mockTransporter = {
    async sendMail(mail) {
      sentPayload = mail;
      return { accepted: ['dest@example.com'] };
    }
  };

  try {
    const result = await sendClinicReport({
      reportType: 'weekly',
      isCron: true,
      now: new Date('2026-12-26T19:10:00Z'),
      transporter: mockTransporter
    });
    assert.equal(result.success, true);
    assert.equal(result.counts.totalPatients, 1);
    assert.equal(result.counts.periodPatients, 1);
    assert.equal(result.counts.lowOrOutMedicines, 1);
  } finally {
    global.fetch = prevFetch;
    for (const k of Object.keys(process.env)) {
      if (!(k in prevEnv)) delete process.env[k];
    }
    Object.assign(process.env, prevEnv);
  }

  assert.ok(sentPayload, 'transporter.sendMail must be called');
  assert.match(sentPayload.subject, /Weekly Clinic Report/);
  assert.match(sentPayload.html, /Mrs\. Uma/);
  assert.match(sentPayload.html, /Pulsatilla/);
  assert.equal(sentPayload.attachments.length, 2);
});

test('cron-backup skips monthly execution cleanly when IST day != 1', async () => {
  const prevSecret = process.env.CRON_SECRET;
  delete process.env.CRON_SECRET;
  try {
    const res = createMockRes();
    // Only asserts skip when UTC+5:30 day != 1 (if today happens to be 1st in IST, test passes regardless)
    const ist = getISTParts(new Date());
    if (ist.d !== 1) {
      await cronBackupHandler({ method: 'GET', headers: {}, query: { type: 'monthly' } }, res);
      assert.equal(res.statusCode, 200);
      assert.equal(res.body?.skipped, true);
    }
  } finally {
    if (prevSecret !== undefined) process.env.CRON_SECRET = prevSecret;
  }
});
