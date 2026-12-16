import test from 'node:test';
import assert from 'node:assert/strict';
import { serializeCsvRows } from '../../lib/github-db.js';
import loginHandler from '../../api/tracker-login.js';
import patientsDataHandler from '../../api/patients-data.js';
import addPatientHandler from '../../api/add-patient.js';
import editPatientHandler from '../../api/edit-patient.js';
import cronBackupHandler from '../../api/cron-backup.js';

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    ended: false,
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(data) { this.body = data; this.ended = true; return this; },
    end() { this.ended = true; return this; }
  };
}

test('API handlers enforce auth & handle complete add/edit/partial-update/read lifecycle', async () => {
  const prevEnv = { ...process.env };
  const prevFetch = global.fetch;

  process.env.TRACKER_USERNAME = 'doctor';
  process.env.TRACKER_PASSWORD = 'test-pass-xyz';
  process.env.AUTH_SECRET = '0123456789abcdef0123456789abcdef';
  process.env.GITHUB_TOKEN = 'ghp_test_token_123456';
  process.env.CRON_SECRET = 'cron-secret-123';

  let csvStore = serializeCsvRows([
    ['Patient ID','Date','Patient Name','Age','Gender','Occupation','City','Diagnosis','Treatment Notes','FollowUp Notes','Fees1','Fees2','Fees3','Fees4','Fees5','Fees6','Fees7','Fees8','Fees9','Fees10','Fees11','Fees12','Feedback Status','Phone','Next Follow-Up','Dispatch Info','Payment Modes','Constitutional'],
    ['261201','16/12/26','Mrs. Kavitha R','32','F','Teacher','Padur','Migraine','Puls 200','[16/12/26] First visit','700','','','','','','','','','','','','Unknown','9876543210','23/12/26','{"mode":"courier"}','1:UPI','{"thermal":"Hot"}']
  ]);

  global.fetch = async (url, opts = {}) => {
    if (!String(url).includes('patients.csv')) {
      return new Response(JSON.stringify({}), { status: 404 });
    }
    if (!opts.method || opts.method === 'GET') {
      return new Response(JSON.stringify({
        sha: 'sha-1',
        content: Buffer.from(csvStore, 'utf8').toString('base64')
      }), { status: 200 });
    }
    if (opts.method === 'PUT') {
      const payload = JSON.parse(opts.body);
      csvStore = Buffer.from(payload.content, 'base64').toString('utf8');
      return new Response(JSON.stringify({ content: { sha: 'sha-2' } }), { status: 200 });
    }
    return new Response('Method Not Allowed', { status: 405 });
  };

  try {
    // 1. Login validation & JWT minting
    const badRes = createMockRes();
    loginHandler({ method: 'POST', headers: {}, body: { username: 'doctor', password: 'wrong' }, socket: { remoteAddress: '10.0.0.1' } }, badRes);
    assert.equal(badRes.statusCode, 401);

    const loginRes = createMockRes();
    loginHandler({ method: 'POST', headers: {}, body: { username: 'doctor', password: 'test-pass-xyz' }, socket: { remoteAddress: '10.0.0.2' } }, loginRes);
    assert.equal(loginRes.statusCode, 200);
    assert.ok(loginRes.body?.token);
    const authHeader = { authorization: `Bearer ${loginRes.body.token}` };

    // 2. Unauthorized read rejection
    const unauthRes = createMockRes();
    await patientsDataHandler({ method: 'GET', headers: {} }, unauthRes);
    assert.equal(unauthRes.statusCode, 401);

    // 3. Partial feedback status update preserves existing metadata & fees
    const partialRes = createMockRes();
    await editPatientHandler({
      method: 'POST',
      headers: authHeader,
      body: { id: '261201', name: 'Mrs. Kavitha R', diagnosis: 'Migraine', feedbackStatus: 'Improved' }
    }, partialRes);
    assert.equal(partialRes.statusCode, 200);

    // 4. Add patient with Fee 12 + metadata, and verify duplicate ID returns 409
    const addRes = createMockRes();
    await addPatientHandler({
      method: 'POST',
      headers: authHeader,
      body: { id: '261299', date: '16/12/26', name: 'New Check', diagnosis: 'Cold', fees1: '500', fees12: '250', phone: '9000011111' }
    }, addRes);
    assert.equal(addRes.statusCode, 200);

    const dupRes = createMockRes();
    await addPatientHandler({
      method: 'POST',
      headers: authHeader,
      body: { id: '261299', date: '16/12/26', name: 'Duplicate', diagnosis: 'Cold' }
    }, dupRes);
    assert.equal(dupRes.statusCode, 409);

    // 5. Read back & confirm zero field corruption
    const readRes = createMockRes();
    await patientsDataHandler({ method: 'GET', headers: authHeader }, readRes);
    assert.equal(readRes.statusCode, 200);
    assert.equal(readRes.body.length, 2);

    const kavitha = readRes.body.find(r => r['Patient ID'] === '261201');
    assert.equal(kavitha['Feedback Status'], 'Improved');
    assert.equal(kavitha['Fees1'], '700');
    assert.equal(kavitha['Phone'], '9876543210');
    assert.equal(kavitha['Next Follow-Up'], '23/12/26');
    assert.equal(kavitha['Constitutional'], '{"thermal":"Hot"}');

    const added = readRes.body.find(r => r['Patient ID'] === '261299');
    assert.equal(added['Fees12'], '250');
    assert.equal(added['Phone'], '9000011111');

    // 6. Delete cleanup check
    const delRes = createMockRes();
    await editPatientHandler({
      method: 'POST',
      headers: authHeader,
      body: { action: 'delete', id: '261299', name: 'New Check' }
    }, delRes);
    assert.equal(delRes.statusCode, 200);

    const readAfterDel = createMockRes();
    await patientsDataHandler({ method: 'GET', headers: authHeader }, readAfterDel);
    assert.equal(readAfterDel.body.length, 1);

    // 7. Cron monthly guard check
    const cronUnauth = createMockRes();
    await cronBackupHandler({ method: 'GET', headers: {}, query: { type: 'weekly' } }, cronUnauth);
    assert.equal(cronUnauth.statusCode, 401);
  } finally {
    global.fetch = prevFetch;
    for (const k of Object.keys(process.env)) {
      if (!(k in prevEnv)) delete process.env[k];
    }
    Object.assign(process.env, prevEnv);
  }
});
