import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execSync, spawn } from 'node:child_process';

const ROOT = process.cwd();
const WEB_DIR = path.join(ROOT, '_android_web');
const SEED_PATH = path.join(ROOT, 'src', '_data', 'medicinesSeed.json');

if (!fs.existsSync(path.join(WEB_DIR, 'index.html'))) {
  throw new Error('Missing _android_web bundle. Run "npm run build && node scripts/prepare-android-web.mjs" first.');
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.webmanifest': 'application/manifest+json'
};

function findBrowserExecutable() {
  if (process.env.CHROME_BIN && fs.existsSync(process.env.CHROME_BIN)) {
    return process.env.CHROME_BIN;
  }
  if (process.platform === 'win32') {
    const winCandidates = [
      'C:/Program Files/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
      'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
      'C:/Program Files/Microsoft/Edge/Application/msedge.exe'
    ];
    for (const c of winCandidates) {
      if (fs.existsSync(c)) return c;
    }
  } else {
    for (const cmd of ['google-chrome', 'chromium', 'chromium-browser']) {
      try {
        const found = execSync(`command -v ${cmd}`, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
        if (found) return found;
      } catch (_) {}
    }
  }
  throw new Error('No headless Chromium/Chrome binary found. Set CHROME_BIN to run E2E UI verification.');
}

function todayDDMMYY(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getFullYear()).slice(-2)}`;
}

const seedMeds = JSON.parse(fs.readFileSync(SEED_PATH, 'utf8'));
if (seedMeds.length > 1) {
  seedMeds[0].quantity = 0;
  seedMeds[1].quantity = 1;
  seedMeds[1].minStock = 2;
}

let mockPatients = [
  {
    'Patient ID': '261201',
    'Date': todayDDMMYY(0),
    'Patient Name': 'Mrs. Kavitha R',
    'Age': '32',
    'Gender': 'F',
    'Occupation': 'Teacher',
    'City': 'Padur',
    'Diagnosis': 'PCOD, Migraine',
    'Treatment Notes': 'Puls 200 (Pills 4-0-4)\nNat Mur 1M (O/W)',
    'FollowUp Notes': `[${todayDDMMYY(0)}] Feeling much calmer, headache reduced.`,
    'Fees1': '700',
    'Fees2': '',
    'Feedback Status': 'Improved',
    'Phone': '9876543210',
    'Next Follow-Up': todayDDMMYY(0),
    'Dispatch Info': JSON.stringify({ mode: 'courier', status: 'Packed', awb: 'DTDC-9921', address: 'Plot 12, OMR Kelambakkam 603103' }),
    'Payment Modes': '1:UPI',
    'Constitutional': JSON.stringify({ thermal: 'Hot', miasm: 'Sycosis', cravings: 'Ice cream, Open air', modalities: '< Warm room', mind: 'Mild, tearful' })
  },
  {
    'Patient ID': '261199',
    'Date': todayDDMMYY(-10),
    'Patient Name': 'Mr. Senthil K',
    'Age': '41',
    'Gender': 'M',
    'Occupation': 'Engineer',
    'City': 'Navalur',
    'Diagnosis': 'Allergic Rhinitis',
    'Treatment Notes': 'Ars Alb 30 (Pills 4-0-4)',
    'FollowUp Notes': `[${todayDDMMYY(-3)}] Sneezing better in morning.`,
    'Fees1': '500',
    'Fees2': '400',
    'Feedback Status': 'Unknown',
    'Phone': '9988776655',
    'Next Follow-Up': todayDDMMYY(-1),
    'Dispatch Info': '',
    'Payment Modes': '1:Cash|2:UPI',
    'Constitutional': ''
  }
];

function createServer() {
  const missingAssets = [];
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlObj = new URL(req.url, 'http://127.0.0.1');
      const p = urlObj.pathname;

      if (p === '/api/tracker-login') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ token: 'test-token-123', user: 'Dr. Kokhila' }));
        return;
      }
      if (p === '/api/patients-data') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(mockPatients));
        return;
      }
      if (p === '/api/add-patient' && req.method === 'POST') {
        let body = '';
        req.on('data', (c) => { body += c; });
        req.on('end', () => {
          const d = JSON.parse(body);
          mockPatients.push({
            'Patient ID': d.id, 'Date': d.date, 'Patient Name': d.name, 'Age': d.age,
            'Gender': d.gender, 'Occupation': d.occup, 'City': d.city, 'Diagnosis': d.diagnosis,
            'Treatment Notes': d.notes, 'FollowUp Notes': d.followUp, 'Fees1': d.fees1,
            'Feedback Status': d.feedbackStatus || 'Unknown',
            'Phone': d.phone || '', 'Next Follow-Up': d.nextFollowUp || '',
            'Dispatch Info': d.dispatchInfo || '', 'Payment Modes': d.paymentModes || '',
            'Constitutional': d.constitutional || ''
          });
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true }));
        });
        return;
      }
      if (p === '/api/edit-patient' && req.method === 'POST') {
        let body = '';
        req.on('data', (c) => { body += c; });
        req.on('end', () => {
          const d = JSON.parse(body);
          const idx = mockPatients.findIndex((x) => x['Patient ID'] === d.id);
          if (idx !== -1) {
            Object.assign(mockPatients[idx], {
              'FollowUp Notes': d.followUp ?? mockPatients[idx]['FollowUp Notes'],
              'Feedback Status': d.feedbackStatus ?? mockPatients[idx]['Feedback Status'],
              'Phone': d.phone ?? mockPatients[idx]['Phone'],
              'Next Follow-Up': d.nextFollowUp ?? mockPatients[idx]['Next Follow-Up'],
              'Payment Modes': d.paymentModes ?? mockPatients[idx]['Payment Modes'],
              'Fees2': d.fees2 ?? mockPatients[idx]['Fees2'],
              'Fees3': d.fees3 ?? mockPatients[idx]['Fees3']
            });
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ success: true }));
        });
        return;
      }
      if (p === '/api/medicines') {
        if (req.method === 'PUT') {
          let body = '';
          req.on('data', (c) => { body += c; });
          req.on('end', () => {
            const d = JSON.parse(body);
            const med = seedMeds.find((m) => m.id === d.id);
            if (med && typeof d.delta === 'number') {
              med.quantity = Math.max(0, (Number(med.quantity) || 0) + d.delta);
            }
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ medicines: seedMeds }));
          });
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ medicines: seedMeds }));
        return;
      }

      let filePath = path.join(WEB_DIR, p === '/' ? 'index.html' : p);
      if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
        filePath = path.join(filePath, 'index.html');
      }
      if (!fs.existsSync(filePath)) {
        missingAssets.push(p);
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, port: server.address().port, missingAssets });
    });
  });
}

class CDP {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.id = 0;
    this.pending = new Map();
    this.events = [];
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message));
        else resolve(msg.result);
      } else if (msg.method) {
        this.events.push(msg);
      }
    });
  }
  async open() {
    await new Promise((r) => this.ws.addEventListener('open', r, { once: true }));
  }
  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  async eval(expression) {
    const res = await this.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (res.exceptionDetails) throw new Error(JSON.stringify(res.exceptionDetails));
    return res.result?.value;
  }
  close() { try { this.ws.close(); } catch (_) {} }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browserBin = findBrowserExecutable();
  const { server, port, missingAssets } = await createServer();
  const baseUrl = `http://127.0.0.1:${port}/?app=1`;
  const profileDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nhc-ui-verify-'));
  const debugPort = 9240 + Math.floor(Math.random() * 500);

  const chromeArgs = [
    '--headless=new',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    `--remote-debugging-port=${debugPort}`,
    '--remote-debugging-address=127.0.0.1',
    `--user-data-dir=${profileDir}`,
    '--no-first-run',
    '--no-default-browser-check',
    baseUrl
  ];
  if (process.platform === 'linux') {
    chromeArgs.unshift('--no-sandbox', '--disable-setuid-sandbox');
  }

  let chromeStderr = '';
  const chrome = spawn(browserBin, chromeArgs, { stdio: ['ignore', 'ignore', 'pipe'] });
  chrome.stderr?.on('data', (chunk) => {
    chromeStderr = (chromeStderr + chunk.toString()).slice(-2000);
  });
  const cleanup = () => {
    try { chrome.kill(); } catch (_) {}
    try { server.close(); } catch (_) {}
    try { fs.rmSync(profileDir, { recursive: true, force: true }); } catch (_) {}
  };

  try {
    let targets = null;
    for (let i = 0; i < 80; i++) {
      try {
        const r = await fetch(`http://127.0.0.1:${debugPort}/json/list`);
        targets = await r.json();
        if (targets.length && targets[0].webSocketDebuggerUrl) break;
      } catch (_) {}
      await wait(250);
    }
    if (!targets || !targets[0]?.webSocketDebuggerUrl) {
      throw new Error(`Failed to attach Chromium CDP (${browserBin}). stderr: ${chromeStderr}`);
    }

    const cdp = new CDP(targets[0].webSocketDebuggerUrl);
    await cdp.open();
    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
    await cdp.send('Page.navigate', { url: baseUrl });
    await wait(900);

    const checkOverflow = async (label) => {
      const res = await cdp.eval(`({
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
        overflow: document.documentElement.scrollWidth - window.innerWidth
      })`);
      console.log(`[Overflow Check] ${label}: scrollW=${res.scrollW}, innerW=${res.innerW}, diff=${res.overflow}`);
      if (res.overflow > 2) throw new Error(`Horizontal overflow at ${label}: ${res.overflow}px`);
    };

    await checkOverflow('Login Portal');

    await cdp.eval(`(() => {
      document.getElementById('userid').value = 'doctor';
      document.getElementById('password').value = 'pass123';
      document.getElementById('tracker-login-form').dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
    })()`);
    await wait(1100);

    await cdp.eval(`(() => { switchNav('today'); NHCClinicalUI.bumpTodayToken(1); NHCClinicalUI.bumpTodayToken(1); })()`);
    await wait(400);
    const todayStats = await cdp.eval(`({
      seen: document.getElementById('today-kpi-seen').textContent,
      fees: document.getElementById('today-kpi-fees').textContent,
      due: document.getElementById('today-kpi-due').textContent,
      token: document.getElementById('today-kpi-token').textContent,
      hero: document.getElementById('today-opd-greeting')?.textContent || ''
    })`);
    if (todayStats.token !== '#2' || Number(todayStats.due) < 2 || !todayStats.hero.includes('Dr. Kokhila')) {
      throw new Error(`Today OPD assertions failed: ${JSON.stringify(todayStats)}`);
    }
    await checkOverflow('Today OPD');

    await cdp.eval(`(() => { openDetailsModal(0); })()`);
    await wait(400);
    const detailsCheck = await cdp.eval(`(() => {
      const tlCount = document.querySelectorAll('#modal-timeline-panel .nhc-tl-item').length;
      const rxHtml = NHCClinical.buildRxReceiptHtml(getMemoryPatients()[0]);
      const parcelHtml = NHCClinical.buildCourierLabelHtml(getMemoryPatients()[0]);
      NHCClinicalUI.openQuickFollowupPanel();
      NHCClinicalUI.repeatPreviousRxIntoFollowup();
      NHCClinicalUI.setNextFollowUpOffset(15, 'qf-next-visit');
      document.getElementById('qf-fee-amount').value = '600';
      return {
        tlCount,
        hasRxHeader: rxHtml.includes('Noble Homoeopathy Clinic') && rxHtml.includes('Puls 200'),
        hasParcel: parcelHtml.includes('Plot 12, OMR Kelambakkam'),
        qfSlot: document.getElementById('qf-fee-slot').value
      };
    })()`);
    if (detailsCheck.tlCount < 2 || !detailsCheck.hasRxHeader || !detailsCheck.hasParcel || detailsCheck.qfSlot !== '2') {
      throw new Error('Details Modal assertions failed');
    }
    await checkOverflow('Details Modal + Quick Follow-Up');
    await cdp.eval(`closeDetailsModal()`);

    await cdp.eval(`(() => { resetFormForAdd(); switchNav('add'); })()`);
    await wait(450);
    const addRxCheck = await cdp.eval(`(() => {
      document.getElementById('rx-remedy-search').value = 'Ars';
      NHCClinicalUI.renderRxSuggestions();
      const sugCount = document.querySelectorAll('#rx-remedy-suggestions .rx-sug-item').length;
      const firstMed = MedicineTracker.getMedicines().find(m => m.quantity > 0);
      NHCClinicalUI.pickRxRemedy(firstMed.id);
      NHCClinicalUI.appendRxToForm();
      NHCClinicalUI.toggleConstitutionalChip('thermal', 'Chilly');
      NHCClinicalUI.toggleConstitutionalChip('miasm', 'Psora');
      NHCClinicalUI.setDispatchMode('courier');
      return {
        sugCount,
        notes: document.getElementById('add-notes').value,
        cons: NHCClinicalUI.collectConstitutionalFromForm()
      };
    })()`);
    if (!addRxCheck.sugCount || !addRxCheck.notes || !addRxCheck.cons.includes('Chilly')) {
      throw new Error('Quick Rx Builder / Constitutional assertions failed');
    }
    await checkOverflow('New Patient + Quick Rx');

    await cdp.eval(`(() => NHCClinicalUI.openToolsTab('cashbook'))()`);
    await wait(300);
    await checkOverflow('Tools Cashbook');

    await cdp.eval(`(() => { NHCClinicalUI.openToolsTab('materia'); document.getElementById('mm-search-input').value='midnight'; NHCClinicalUI.renderMateriaMedicaPanel(); })()`);
    await wait(300);
    const mmCount = await cdp.eval(`document.querySelectorAll('#mm-cards-list .mm-card').length`);
    if (mmCount < 1) throw new Error('Materia Medica filter failed');
    await checkOverflow('Tools Materia Medica');

    await cdp.eval(`(() => NHCClinicalUI.openToolsTab('reorder'))()`);
    await wait(400);
    const reorderCount = await cdp.eval(`document.querySelectorAll('#reorder-cart-list .nhc-mini-row').length`);
    if (reorderCount < 2) throw new Error('Reorder Cart count failed');
    await checkOverflow('Tools Reorder');

    await cdp.eval(`(() => NHCClinicalUI.openToolsTab('upi'))()`);
    await wait(300);
    const hasQrSvg = await cdp.eval(`Boolean(document.querySelector('#upi-qr-canvas svg'))`);
    if (!hasQrSvg) throw new Error('UPI QR failed to render SVG');
    await checkOverflow('Tools UPI QR');

    await cdp.eval(`(() => {
      nhcOfflineQueue.enqueue({ type: 'edit-patient', patientId: '999', endpoint: '/api/edit-patient', payload: { id: '999', name: 'Offline Test', diagnosis: 'Fever' }, label: 'Offline Test (#999)' });
      NHCClinicalUI.openToolsTab('security');
    })()`);
    await wait(300);
    const queueText = await cdp.eval(`document.getElementById('offline-queue-list').innerText`);
    if (!queueText.includes('Offline Test')) throw new Error('Offline Queue render failed');

    // Core screens: Patients DB -> Feedback Status -> Quick Update (preserving Phone) -> Analytics -> Medicines -> Edit
    await cdp.eval(`(() => { switchNav('db'); })()`);
    await wait(350);
    const dbCards = await cdp.eval(`document.querySelectorAll('#patients-cards-view .patient-card').length`);
    if (dbCards < 2) throw new Error(`Expected >=2 patient cards in DB view, got ${dbCards}`);
    await checkOverflow('Patients DB');

    await cdp.eval(`(() => { switchNav('feedback-status'); })()`);
    await wait(350);
    await checkOverflow('Feedback Status Tab');
    await cdp.eval(`(() => quickUpdateFeedbackStatus(1, 'Improved'))()`);
    await wait(450);
    const afterFbCheck = await cdp.eval(`({
      st: getMemoryPatients()[1]['Feedback Status'],
      phone: getMemoryPatients()[1]['Phone']
    })`);
    if (afterFbCheck.st !== 'Improved' || afterFbCheck.phone !== '9988776655') {
      throw new Error(`Feedback update failed or wiped phone: ${JSON.stringify(afterFbCheck)}`);
    }

    await cdp.eval(`(() => { switchNav('analytics'); })()`);
    await wait(350);
    await checkOverflow('Analytics Tab');

    await cdp.eval(`(() => { switchNav('medicines'); })()`);
    await wait(400);
    const medCards = await cdp.eval(`document.querySelectorAll('#med-cards-view .patient-card').length`);
    if (medCards < 1) throw new Error(`Expected medicine cards to render, got ${medCards}`);
    await checkOverflow('Medicines Tracker');

    await cdp.eval(`(() => { triggerEditWorkflow(0); })()`);
    await wait(300);
    const editFields = await cdp.eval(`({
      mode: document.getElementById('edit-mode-flag').value,
      phone: document.getElementById('add-phone')?.value || '',
      nextFu: document.getElementById('add-next-followup')?.value || '',
      fee1: document.getElementById('add-fee1').value
    })`);
    if (editFields.mode !== 'true' || editFields.phone !== '9876543210' || editFields.fee1 !== '700') {
      throw new Error(`Edit workflow population failed: ${JSON.stringify(editFields)}`);
    }
    await checkOverflow('Edit Patient');

    if (missingAssets.length > 0) {
      throw new Error(`Missing 404 assets in _android_web: ${missingAssets.join(', ')}`);
    }
    const runtimeErrors = cdp.events.filter((e) => e.method === 'Runtime.exceptionThrown');
    if (runtimeErrors.length > 0) {
      throw new Error(`Runtime JS exceptions: ${JSON.stringify(runtimeErrors)}`);
    }

    console.log('[verify-clinical-ui] ALL 15 CLINICAL FEATURES, CORE TABS, EDIT/FEEDBACK ROUND-TRIP & BUNDLE ASSETS VERIFIED CLEANLY (0 overflow, 0 404s, 0 runtime errors).');
    cdp.close();
  } finally {
    cleanup();
  }
})().catch((err) => {
  console.error('UI VERIFICATION FAILED:', err);
  process.exit(1);
});
