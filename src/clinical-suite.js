/**
 * Noble Homoeopathy Clinic — Clinical Suite Utilities (#1-#15)
 * Materia Medica reference, Branded Rx & Receipt PDF builder, Parcel Label,
 * UPI QR collector, Cashbook aggregator, Reorder cart, and Timeline parser.
 */
(function () {
  'use strict';

  const CLINIC_INFO = {
    name: 'Noble Homoeopathy Clinic',
    doctor: 'Dr. Kokhila',
    phone: '+91-6383095276',
    whatsapp: '916383095276',
    upiId: '6383095276@upi',
    upiName: 'Noble Homoeopathy Clinic',
    address: 'Akshaya Adena, A2 Block, Ground Floor, Rajiv Gandhi Salai, Padur, Chennai 603103'
  };

  function esc(val) {
    return String(val ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatDDMMYY(d) {
    const dt = d instanceof Date ? d : new Date();
    const dd = String(dt.getDate()).padStart(2, '0');
    const mm = String(dt.getMonth() + 1).padStart(2, '0');
    const yy = String(dt.getFullYear()).slice(-2);
    return `${dd}/${mm}/${yy}`;
  }

  function todayDDMMYY() {
    return formatDDMMYY(new Date());
  }

  function addDaysDDMMYY(days, baseDate) {
    const dt = baseDate ? new Date(baseDate.getTime()) : new Date();
    dt.setDate(dt.getDate() + (Number(days) || 0));
    return formatDDMMYY(dt);
  }

  function parseDateStr(str) {
    const s = String(str || '').trim();
    if (!s) return null;
    // Match DD/MM/YY or DD/MM/YYYY or DD-MM-YY
    const m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
    if (m) {
      const dd = parseInt(m[1], 10);
      const mm = parseInt(m[2], 10) - 1;
      let yy = parseInt(m[3], 10);
      if (yy < 100) yy += 2000;
      const dt = new Date(yy, mm, dd);
      if (!Number.isNaN(dt.getTime())) return dt;
    }
    // Match YYYY-MM-DD
    const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (iso) {
      const dt = new Date(parseInt(iso[1], 10), parseInt(iso[2], 10) - 1, parseInt(iso[3], 10));
      if (!Number.isNaN(dt.getTime())) return dt;
    }
    return null;
  }

  function startOfDay(d) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate());
  }

  function dayDiffFromToday(dateStr) {
    const dt = parseDateStr(dateStr);
    if (!dt) return null;
    const today = startOfDay(new Date());
    const target = startOfDay(dt);
    return Math.round((target.getTime() - today.getTime()) / 86400000);
  }

  function getPatientTotalFees(p) {
    let sum = 0;
    for (let f = 1; f <= 12; f++) {
      const v = parseFloat(p && p[`Fees${f}`]);
      if (!Number.isNaN(v)) sum += v;
    }
    return sum;
  }

  function getNextEmptyFeeSlot(p) {
    for (let f = 1; f <= 12; f++) {
      const v = String((p && p[`Fees${f}`]) ?? '').trim();
      if (!v) return f;
    }
    return 12;
  }

  function parseJsonSafe(raw, fallback) {
    if (!raw) return fallback;
    if (typeof raw === 'object') return raw;
    try {
      const parsed = JSON.parse(String(raw));
      return parsed && typeof parsed === 'object' ? parsed : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function parsePaymentModes(raw) {
    const map = {};
    const str = String(raw || '').trim();
    if (!str) return map;
    if (str.startsWith('{')) return parseJsonSafe(str, {});
    str.split('|').forEach(part => {
      const [k, v] = part.split(':');
      if (k && v) map[k.trim()] = v.trim();
    });
    return map;
  }

  function serializePaymentModes(map) {
    if (!map || typeof map !== 'object') return '';
    return Object.entries(map)
      .filter(([, v]) => v)
      .sort((a, b) => Number(a[0]) - Number(b[0]))
      .map(([k, v]) => `${k}:${v}`)
      .join('|');
  }

  function parseDispatchInfo(raw) {
    const base = { mode: 'clinic', status: 'Clinic Visit', awb: '', address: '' };
    const parsed = parseJsonSafe(raw, null);
    if (parsed) return Object.assign(base, parsed);
    return base;
  }

  function parseConstitutional(raw) {
    const base = { thermal: '', cravings: '', modalities: '', mind: '', miasm: '' };
    const parsed = parseJsonSafe(raw, null);
    if (parsed) return Object.assign(base, parsed);
    return base;
  }

  // ---- #11 Visual Patient Visit Timeline Parser ----
  function extractTimestampedBlocks(text, sourceLabel) {
    const blocks = [];
    const lines = String(text || '').split(/\r?\n/);
    let current = null;
    lines.forEach(line => {
      const trimmed = line.trim();
      if (!trimmed) return;
      const dateMatch = trimmed.match(/^\[?(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4})\]?[\s:\-]*(.*)$/);
      if (dateMatch) {
        if (current) blocks.push(current);
        current = {
          date: dateMatch[1].replace(/-/g, '/'),
          source: sourceLabel,
          text: dateMatch[2] || trimmed
        };
      } else if (current) {
        current.text += '\n' + trimmed;
      } else {
        blocks.push({ date: '', source: sourceLabel, text: trimmed });
      }
    });
    if (current) blocks.push(current);
    return blocks;
  }

  function buildVisitTimeline(patient) {
    const p = patient || {};
    const payModes = parsePaymentModes(p['Payment Modes']);
    const events = [];

    if (p['Date'] || p['Diagnosis']) {
      events.push({
        date: p['Date'] || 'Initial',
        sortTs: (parseDateStr(p['Date']) || new Date(0)).getTime(),
        badge: 'First Visit',
        tone: 'primary',
        title: p['Diagnosis'] || 'Initial Case Registration',
        detail: p['Treatment Notes'] ? String(p['Treatment Notes']).split('\n')[0] : '',
        fee: p['Fees1'] ? `Fee 1: ₹${p['Fees1']}${payModes['1'] ? ' (' + payModes['1'] + ')' : ''}` : ''
      });
    }

    const followBlocks = extractTimestampedBlocks(p['FollowUp Notes'], 'Follow-Up');
    const noteBlocks = extractTimestampedBlocks(p['Treatment Notes'], 'Rx Note').filter(b => b.date);

    let feeCursor = 2;
    followBlocks.forEach(blk => {
      const feeVal = p[`Fees${feeCursor}`];
      const modeVal = payModes[String(feeCursor)] || '';
      const feeText = feeVal ? `Fee ${feeCursor}: ₹${feeVal}${modeVal ? ' (' + modeVal + ')' : ''}` : '';
      if (feeVal) feeCursor++;
      events.push({
        date: blk.date || 'Follow-Up',
        sortTs: (parseDateStr(blk.date) || new Date(1)).getTime(),
        badge: 'Follow-Up',
        tone: 'teal',
        title: blk.date ? `Consultation on ${blk.date}` : 'Follow-Up Note',
        detail: blk.text,
        fee: feeText
      });
    });

    noteBlocks.forEach(blk => {
      // Avoid duplicating if initial registration date already matches
      if (blk.date === p['Date']) return;
      events.push({
        date: blk.date,
        sortTs: (parseDateStr(blk.date) || new Date(1)).getTime(),
        badge: 'Rx Update',
        tone: 'amber',
        title: `Prescription logged (${blk.date})`,
        detail: blk.text,
        fee: ''
      });
    });

    // Any remaining logged fee slots not matched by dated follow-ups
    for (let f = feeCursor; f <= 12; f++) {
      if (p[`Fees${f}`]) {
        const modeVal = payModes[String(f)] || '';
        events.push({
          date: `Visit #${f}`,
          sortTs: Date.now() + f,
          badge: `Fee ${f}`,
          tone: 'rose',
          title: `Payment Slot #${f} Recorded`,
          detail: modeVal ? `Mode: ${modeVal}` : 'Payment logged',
          fee: `₹${p[`Fees${f}`]}`
        });
      }
    }

    if (p['Next Follow-Up']) {
      const diff = dayDiffFromToday(p['Next Follow-Up']);
      const dueTag = diff === 0 ? 'Due Today' : (diff < 0 ? `Overdue by ${Math.abs(diff)}d` : `In ${diff}d`);
      events.push({
        date: p['Next Follow-Up'],
        sortTs: Number.MAX_SAFE_INTEGER,
        badge: 'Next Visit',
        tone: diff !== null && diff <= 0 ? 'rose' : 'indigo',
        title: `Scheduled Follow-Up (${dueTag})`,
        detail: p['Feedback Status'] ? `Current outcome status: ${p['Feedback Status']}` : '',
        fee: ''
      });
    }

    return events.sort((a, b) => a.sortTs - b.sortTs);
  }

  // ---- #10 Built-In Offline Homeopathic Materia Medica Reference ----
  const MATERIA_MEDICA = [
    {
      name: 'Aconite', aliases: ['Aconitum Napellus'],
      thermal: 'Ambithermal / Worse dry cold wind',
      keynotes: 'Sudden onset after cold dry wind or fright; acute panic/restlessness; high fever without sweat; early croup/otitis.',
      worse: '< Cold dry winds, midnight, noise, warm room',
      better: '> Open air, rest, perspiration',
      comp: 'Sulphur, Belladonna, Arnica'
    },
    {
      name: 'Apis Mel', aliases: ['Apis'],
      thermal: 'Hot',
      keynotes: 'Stinging burning pains (like bee sting); baggy puffy edema (eyelids, joints, Urticaria); thirstless in fever/dropsy.',
      worse: '< Heat in any form, touch, pressure, late afternoon',
      better: '> Cold bathing, cold applications, open air',
      comp: 'Natrum Mur, Arsenicum'
    },
    {
      name: 'Arnica', aliases: ['Arnica Montana'],
      thermal: 'Chilly / Warm head',
      keynotes: 'Blunt trauma, bruises, strains, post-surgical/dental soreness; bruised sore feeling ("bed feels too hard"); says he is well.',
      worse: '< Touch, motion, damp cold, wine',
      better: '> Lying down with head low',
      comp: 'Aconite, Hypericum, Rhus Tox'
    },
    {
      name: 'Ars Alb', aliases: ['Arsenicum Album'],
      thermal: 'Very Chilly',
      keynotes: 'Midnight 12-2 AM aggravation; marked prostration & mental anxiety; burning pains relieved by heat; sips warm water often.',
      worse: '< Midnight (12-2 AM), cold, wet weather, spoiled food',
      better: '> Heat, warm drinks, elevating head',
      comp: 'Phosphorus, Sulphur, Thuja, Allium Cepa'
    },
    {
      name: 'Bell', aliases: ['Belladonna'],
      thermal: 'Hot / Congestive',
      keynotes: 'Sudden violent onset; throbbing arteries, bright red flushed face, dilated pupils, hot skin with cool feet; right-sided affinity.',
      worse: '< Touch, jar/jolt, light, noise, draft, 3 PM',
      better: '> Semi-erect posture, dark quiet room',
      comp: 'Calc Carb, Hepar Sulph'
    },
    {
      name: 'Bryonia', aliases: ['Bry'],
      thermal: 'Hot (drinks cold)',
      keynotes: 'Every pain worse from least motion; splitting headache, dry mucous membranes, large thirst for cold water at long intervals; stitches in chest.',
      worse: '< Least motion, heat, morning, touch',
      better: '> Pressure, lying on painful side, complete rest, cold things',
      comp: 'Alumina, Rhus Tox, Kali Carb'
    },
    {
      name: 'Calc Carb', aliases: ['CC', 'Calcarea Carbonica'],
      thermal: 'Chilly (sweaty head)',
      keynotes: 'Fair, fatty, flabby constitution; profuse sour head sweat during sleep; delayed dentition/milestones; cold damp feet; cracks on palms/soles; cravings for eggs.',
      worse: '< Cold wet weather, exertion, ascending stairs, full moon',
      better: '> Dry weather, lying on painful side',
      comp: 'Belladonna, Rhus Tox, Lycopodium'
    },
    {
      name: 'Calendula', aliases: ['Calendula Officinalis'],
      thermal: 'Chilly',
      keynotes: 'Top vulnerary for open cuts, lacerations, torn wounds & post-op granulation; prevents suppuration.',
      worse: '< Damp heavy cloudy weather',
      better: '> Warmth, walking about',
      comp: 'Hepar Sulph'
    },
    {
      name: 'Canth', aliases: ['Cantharis'],
      thermal: 'Hot / Irritable',
      keynotes: 'Intolerable urging & cutting burning pain before, during, and after urination; scalds and vesicular burns.',
      worse: '< Touch, urinating, drinking cold water/coffee',
      better: '> Warm applications, rubbing',
      comp: 'Camphora (antidote), Apis'
    },
    {
      name: 'Carbo Veg', aliases: ['Carb Veg', 'Carbo Vegetabilis'],
      thermal: 'Cold skin yet desires fan',
      keynotes: 'Great flatulence in upper abdomen with relief from eructation; icy cold knees/extremities; air hunger ("wants to be fanned"); state of collapse.',
      worse: '< Evening, fatty/rich food, tight clothes',
      better: '> Eructations, cool air/fanning',
      comp: 'Arsenicum, China, Kali Carb'
    },
    {
      name: 'Causticum', aliases: ['Caustic'],
      thermal: 'Chilly (better damp wet!)',
      keynotes: 'Rawness and hoarseness of larynx (< morning); involuntary urination while coughing/sneezing; tendon contractures & warts near fingernails.',
      worse: '< Clear dry cold weather, raw winds, twilight',
      better: '> Damp wet weather, cold sips of water, warmth of bed',
      comp: 'Carbo Veg, Petroselinum, Merc'
    },
    {
      name: 'Chamomil', aliases: ['Chamomilla'],
      thermal: 'Hot',
      keynotes: 'Extreme hyper-sensitivity to pain; irritable/capricious child wants carried continuously; one cheek red & hot, one pale; green watery teething stool.',
      worse: '< Heat, anger, night, 9 PM, open air',
      better: '> Being carried, warm wet weather',
      comp: 'Belladonna, Mag Carb'
    },
    {
      name: 'China', aliases: ['Cinchona'],
      thermal: 'Chilly',
      keynotes: 'Weakness/exhaustion from vital fluid loss (blood, diarrhea, lactation); whole abdomen distended without relief from belching; periodic fever/headache.',
      worse: '< Light touch (firm pressure helps), drafts, every other day',
      better: '> Hard pressure, bending double, warmth',
      comp: 'Ferrum Met, Ars Alb, Carbo Veg'
    },
    {
      name: 'Drosera', aliases: ['Dros'],
      thermal: 'Chilly',
      keynotes: 'Deep hoarse barking paroxysmal cough (choking, vomiting phlegm/food) right after lying down at night; tubercular miasm affinity.',
      worse: '< After midnight, lying down, warmth of bed, laughing',
      better: '> Holding chest firmly, open air',
      comp: 'Sulphur, Nux Vom'
    },
    {
      name: 'Dulcam', aliases: ['Dulcamara'],
      thermal: 'Chilly (< cold damp)',
      keynotes: 'Complaints triggered whenever hot days turn into cold damp nights (autumn/rainy); thick crusty skin eruptions; nasal catarrh in wet weather.',
      worse: '< Cold damp weather, getting wet/chilled while heated',
      better: '> Moving about, external warmth, dry weather',
      comp: 'Baryta Carb, Kali Sulph'
    },
    {
      name: 'Gels', aliases: ['Gelsemium'],
      thermal: 'Chilly / Dull',
      keynotes: '3 Ds: Dizziness, Drowsiness, Dullness; heavy drooping eyelids; flu with trembling & chill up/down spine; anticipatory anxiety (stage fright).',
      worse: '< Damp weather, fog, bad news, 10 AM',
      better: '> Profuse urination, stimulants, open air',
      comp: 'Baptisia, Sepia'
    },
    {
      name: 'Graph', aliases: ['Graphites'],
      thermal: 'Chilly',
      keynotes: 'Moist, cracked eczema behind ears, flexures, oozing thick honey-like sticky fluid; deformed brittle nails; obstinate constipation.',
      worse: '< Warmth, night, during/after menses',
      better: '> Dark, wrapping up',
      comp: 'Ars Alb, Causticum, Hepar Sulph'
    },
    {
      name: 'Hepar Sul', aliases: ['Hepar Sulph'],
      thermal: 'Extremely Chilly',
      keynotes: 'Splinter-like sticking pains in tonsils/boils; intense suppuration & foul cheese odor; hypersensitive to drafts, touch & pain; croup cough after cold dry wind.',
      worse: '< Slightest cold draft, uncovering, touch, night',
      better: '> Wrapping head warmly, damp weather, warmth',
      comp: 'Silicea, Calendula, Iodum'
    },
    {
      name: 'Ignatia', aliases: ['Ignatia Amara'],
      thermal: 'Chilly',
      keynotes: 'Acute grief, silent brooding, frequent sighing; lump in throat (globus hystericus) better by swallowing solids; paradoxical symptoms (sore throat > solids).',
      worse: '< Emotions/grief, coffee, tobacco, consolation',
      better: '> Deep inspiration, warmth, changing position',
      comp: 'Natrum Mur'
    },
    {
      name: 'Ipecac', aliases: ['Ipecacuanha'],
      thermal: 'Warm / > Open air',
      keynotes: 'Persistent nausea with a CLEAN tongue; vomiting brings NO relief; spasmodic asthmatic cough with wheezing/gagging; bright red painless hemorrhage.',
      worse: '< Warm moist wind, lying down, veal/pork',
      better: '> Open air, resting with eyes closed',
      comp: 'Antim Tart, Cuprum Met, Ars Alb'
    },
    {
      name: 'Kali Bich', aliases: ['K Bich'],
      thermal: 'Chilly (< cold)',
      keynotes: 'Ropy, stringy, tough yellow-green discharges (sinus, sputum, leucorrhea); pain in small spots coverable with fingertip; sinus pressure at root of nose.',
      worse: '< Cold, damp morning, 2-3 AM, beer',
      better: '> Heat, motion',
      comp: 'Ars Alb, Phosphorus'
    },
    {
      name: 'Lyco', aliases: ['Lycopodium'],
      thermal: 'Hot / Craves sweets & warm drinks',
      keynotes: '4–8 PM aggravation; right-to-left spread (tonsils, ovaries, hernia); lower abdomen bloating right after few mouthfuls; uric acid gravel; confident outer face/inner insecurity.',
      worse: '< 4 to 8 PM, right side, tight belt, warm room',
      better: '> Motion, warm food/drinks, uncovering head',
      comp: 'Iodum, Chelidonium, Calc Carb'
    },
    {
      name: 'Merc Sol', aliases: ['Merc'],
      thermal: 'Thermally fragile (human thermometer)',
      keynotes: 'Profuse offensive night sweats that give no relief; flabby indented tongue with heavy salivation & metallic odor; creeping ulcerations; < heat of bed AND cold.',
      worse: '< Night, warmth of bed, damp weather, perspiration',
      better: '> Moderate rest temperature',
      comp: 'Badiaga, Belladonna'
    },
    {
      name: 'NM', aliases: ['Natrum Mur'],
      thermal: 'Hot',
      keynotes: 'Suppressed grief / dwells on past hurts; intense craving for SALT; mapped tongue; hammering morning migraine (sunrise to sunset); cold sores on lips; < 10-11 AM.',
      worse: '< Consolation, 10-11 AM, sun/heat, seashore',
      better: '> Open air, cold bathing, skipping meals',
      comp: 'Apis, Sepia, Ignatia'
    },
    {
      name: 'Nux Vom', aliases: ['Nux Vomica'],
      thermal: 'Chilly',
      keynotes: 'Type-A hurried irritable overworked patient; digestive sluggishness, ineffectual urging for stool; hangover/stimulant sensitivity; wakes 3-4 AM thinking about work.',
      worse: '< Morning, cold, drafts, spices/alcohol, mental exertion',
      better: '> Uninterrupted nap, evening, warmth',
      comp: 'Sulphur, Sepia, Bryonia'
    },
    {
      name: 'Phos', aliases: ['Phosphorus'],
      thermal: 'Chilly yet craves cold drinks',
      keynotes: 'Friendly sympathetic open constitution; craves ice-cold water (vomited once warm in stomach); easy bright hemorrhage; burning between scapulae; anxiety at twilight.',
      worse: '< Twilight, lying on left side, thunderstorms',
      better: '> Cold food/drinks, sleep, rubbing, company',
      comp: 'Ars Alb, Allium Cepa, Carbo Veg'
    },
    {
      name: 'Puls', aliases: ['Pulsatilla'],
      thermal: 'Hot / Chilly symptoms mixed, > Cool air',
      keynotes: 'Mild, yielding, tearful disposition; THIRSTLESS; changeable shifting pains & stools; bland thick yellowish-green discharge; PCOD / scanty delayed menses; craves consolation.',
      worse: '< Warm stuffy room, rich fatty food, evening, hanging feet',
      better: '> Cool open air, gentle motion, cold applications, sympathy',
      comp: 'Silicea, Kali Sulph, Stannum'
    },
    {
      name: 'Rhus Tox', aliases: ['Rhus'],
      thermal: 'Chilly',
      keynotes: 'Rusty-gate modality: stiff & painful on first motion, BETTER by continued motion; triangular red tip on tongue; itching vesicular skin eruptions; chilly before rain.',
      worse: '< First motion, cold wet rainy weather, rest, night',
      better: '> Continued motion, hot bath, warm dry wrapping',
      comp: 'Bryonia, Calc Carb, Bovista'
    },
    {
      name: 'Ruta', aliases: ['Ruta Graveolens'],
      thermal: 'Chilly',
      keynotes: 'Periosteum, cartilage, wrist/ankle sprains & flexor tendons; eyestrain headaches from fine screen/reading work; ganglions; bruised bone pain.',
      worse: '< Lying down, cold wet weather, overstraining eyes',
      better: '> Motion, warmth',
      comp: 'Calc Phos, Symphytum'
    },
    {
      name: 'Sepia', aliases: ['Sep'],
      thermal: 'Chilly',
      keynotes: 'Hormonal/uterine bearing-down sensation ("crosses legs"); brownish butterfly chloasma saddle on cheeks; indifference to loved ones; better vigorous exercise/dancing.',
      worse: '< Cold air, standing, before thunderstorm, morning/evening',
      better: '> Vigorous exercise, warmth of bed, crossing limbs',
      comp: 'Natrum Mur, Nux Vom, Sabadilla'
    },
    {
      name: 'Silicea', aliases: ['SIL', 'Silica'],
      thermal: 'Very Chilly',
      keynotes: 'Promotes expulsion of splinters/foreign bodies & finishes lingering abscesses; offensive foot sweat; shy lacking stamina/grit; constipation bashful stool.',
      worse: '< Cold air, uncovering head/feet, new moon',
      better: '> Warmth, wrapping up head tightly',
      comp: 'Pulsatilla, Thuja, Sanicula'
    },
    {
      name: 'Sulphur', aliases: ['Sulph'],
      thermal: 'Hot (burning soles)',
      keynotes: 'Ragged philosopher/theorist; burning hot soles stuck out of bed covers at night; intense skin itching (< warmth/washing); red orifices; 11 AM empty faintness in stomach.',
      worse: '< Bathing/washing, standing, 11 AM, warmth of bed',
      better: '> Dry warm weather, lying on right side',
      comp: 'Aconite, Nux Vom, Aloe'
    },
    {
      name: 'Thuja', aliases: ['Thuja Occidentalis'],
      thermal: 'Chilly',
      keynotes: 'Master anti-sycotic remedy; fig-warts, condylomata, polyps, chalazion, left-sided affinity; greasy skin, forked urine stream; fixed delusion of fragility.',
      worse: '< Damp weather, 3 AM/3 PM, tea/onions, vaccinations',
      better: '> Stretching out, warmth, while coryza flows',
      comp: 'Medorrhinum, Sabina, Silicea'
    }
  ];

  // ---- #5 Branded Digital Prescription & Fee Receipt HTML Builder ----
  function buildRxReceiptHtml(patient, opts) {
    const p = patient || {};
    const options = opts || {};
    const payModes = parsePaymentModes(p['Payment Modes']);
    const dispatch = parseDispatchInfo(p['Dispatch Info']);
    const cons = parseConstitutional(p['Constitutional']);
    const today = todayDDMMYY();

    const feeRows = [];
    let totalFee = 0;
    for (let f = 1; f <= 12; f++) {
      const raw = p[`Fees${f}`];
      const num = parseFloat(raw);
      if (raw !== undefined && raw !== null && String(raw).trim() !== '' && !Number.isNaN(num)) {
        totalFee += num;
        feeRows.push(`
          <tr>
            <td>Visit / Fee #${f}</td>
            <td>${esc(payModes[String(f)] || 'Standard')}</td>
            <td style="text-align:right; font-weight:700;">₹${num.toLocaleString('en-IN')}</td>
          </tr>
        `);
      }
    }

    const consTags = [
      cons.thermal ? `Thermal: ${cons.thermal}` : '',
      cons.miasm ? `Miasm: ${cons.miasm}` : '',
      cons.cravings ? `Cravings: ${cons.cravings}` : '',
      cons.modalities ? `Modalities: ${cons.modalities}` : ''
    ].filter(Boolean);

    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Prescription & Receipt - ${esc(p['Patient Name'] || p['Patient ID'] || 'Patient')}</title>
<style>
  @page { size: A4; margin: 14mm; }
  body { font-family: 'Segoe UI', Arial, sans-serif; color: #0f172a; margin: 0; padding: 18px; line-height: 1.5; }
  .sheet { max-width: 760px; margin: 0 auto; border: 1.5px solid #cbd5e1; border-radius: 12px; padding: 24px 28px; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2.5px solid #0284c7; padding-bottom: 14px; margin-bottom: 16px; }
  .clinic-name { font-size: 22px; font-weight: 800; color: #0b2545; margin: 0; }
  .clinic-sub { font-size: 12.5px; color: #475569; margin: 4px 0 0; max-width: 440px; }
  .doc-badge { text-align: right; }
  .doc-name { font-size: 15px; font-weight: 800; color: #0284c7; margin: 0; }
  .doc-meta { font-size: 11.5px; color: #64748b; margin: 2px 0 0; }
  .pt-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; margin-bottom: 16px; font-size: 12.5px; }
  .pt-lbl { font-size: 10px; font-weight: 700; text-transform: uppercase; color: #64748b; letter-spacing: 0.05em; }
  .pt-val { font-weight: 700; color: #0f172a; margin-top: 2px; }
  .section { margin-bottom: 16px; }
  .sec-title { font-size: 12px; font-weight: 800; text-transform: uppercase; color: #0284c7; letter-spacing: 0.06em; margin-bottom: 6px; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
  .rx-box { background: #f0f9ff; border: 1px solid #bae6fd; border-radius: 8px; padding: 14px 16px; white-space: pre-wrap; font-size: 13.5px; font-weight: 600; color: #0c4a6e; min-height: 70px; }
  .rx-symbol { font-size: 22px; font-weight: 900; color: #0284c7; margin-right: 6px; }
  .notes-box { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 8px; padding: 12px 14px; white-space: pre-wrap; font-size: 12.5px; color: #334155; }
  .cons-chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
  .chip { background: #eff6ff; border: 1px solid #bfdbfe; color: #1d4ed8; font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 999px; }
  table.fee-tbl { width: 100%; border-collapse: collapse; font-size: 12.5px; margin-top: 6px; }
  table.fee-tbl th, table.fee-tbl td { border-bottom: 1px solid #e2e8f0; padding: 7px 10px; text-align: left; }
  table.fee-tbl th { background: #f8fafc; font-size: 11px; text-transform: uppercase; color: #475569; }
  .total-row td { background: #ecfeff; font-weight: 800; color: #0e7490; font-size: 14px; border-top: 1.5px solid #06b6d4; }
  .footer { display: flex; justify-content: space-between; align-items: flex-end; margin-top: 26px; padding-top: 14px; border-top: 1px dashed #cbd5e1; font-size: 11.5px; color: #64748b; }
  .sig-box { text-align: right; }
  .sig-line { font-weight: 800; color: #0b2545; font-size: 13px; margin-top: 22px; }
</style>
</head>
<body>
  <div class="sheet">
    <div class="header">
      <div>
        <h1 class="clinic-name">${esc(CLINIC_INFO.name)}</h1>
        <p class="clinic-sub">${esc(CLINIC_INFO.address)}<br>Phone / WhatsApp: ${esc(CLINIC_INFO.phone)} • UPI: ${esc(CLINIC_INFO.upiId)}</p>
      </div>
      <div class="doc-badge">
        <p class="doc-name">${esc(CLINIC_INFO.doctor)}</p>
        <p class="doc-meta">Classical &amp; Holistic Homeopathy<br>Printed: ${esc(today)}</p>
      </div>
    </div>

    <div class="pt-grid">
      <div><div class="pt-lbl">Patient ID</div><div class="pt-val">#${esc(p['Patient ID'] || '-')}</div></div>
      <div><div class="pt-lbl">Patient Name</div><div class="pt-val">${esc(p['Patient Name'] || '-')}</div></div>
      <div><div class="pt-lbl">Age / Sex</div><div class="pt-val">${esc([p['Age'], p['Gender']].filter(Boolean).join(' / ') || 'N/A')}</div></div>
      <div><div class="pt-lbl">Reg. Date / City</div><div class="pt-val">${esc(p['Date'] || '-')} • ${esc(p['City'] || '-')}</div></div>
    </div>

    <div class="section">
      <div class="sec-title">Clinical Diagnosis</div>
      <div style="font-size:14px; font-weight:700; color:#0f172a;">${esc(p['Diagnosis'] || 'Homeopathic Consultation')}</div>
      ${consTags.length ? `<div class="cons-chips">${consTags.map(t => `<span class="chip">${esc(t)}</span>`).join('')}</div>` : ''}
    </div>

    <div class="section">
      <div class="sec-title"><span class="rx-symbol">&#8478;</span> Treatment Notes &amp; Prescription</div>
      <div class="rx-box">${esc(p['Treatment Notes'] || 'As advised during consultation.')}</div>
    </div>

    ${p['FollowUp Notes'] ? `
    <div class="section">
      <div class="sec-title">Follow-Up Observations</div>
      <div class="notes-box">${esc(p['FollowUp Notes'])}</div>
    </div>` : ''}

    ${p['Next Follow-Up'] || dispatch.mode === 'courier' ? `
    <div class="section" style="display:flex; gap:14px; flex-wrap:wrap; font-size:12.5px;">
      ${p['Next Follow-Up'] ? `<div style="background:#eef2ff; border:1px solid #c7d2fe; color:#3730a3; padding:6px 12px; border-radius:8px; font-weight:700;">Next Review Due: ${esc(p['Next Follow-Up'])}</div>` : ''}
      ${dispatch.mode === 'courier' ? `<div style="background:#fef3c7; border:1px solid #fde68a; color:#92400e; padding:6px 12px; border-radius:8px; font-weight:700;">Courier Dispatch: ${esc(dispatch.status || 'Pending')}${dispatch.awb ? ' • AWB: ' + esc(dispatch.awb) : ''}</div>` : ''}
    </div>` : ''}

    ${options.includeReceipt !== false ? `
    <div class="section">
      <div class="sec-title">Official Fee Receipt</div>
      ${feeRows.length ? `
      <table class="fee-tbl">
        <thead><tr><th>Item / Visit</th><th>Mode</th><th style="text-align:right;">Amount (INR)</th></tr></thead>
        <tbody>
          ${feeRows.join('')}
          <tr class="total-row"><td colspan="2">Total Paid</td><td style="text-align:right;">₹${totalFee.toLocaleString('en-IN')}</td></tr>
        </tbody>
      </table>` : `<div style="font-size:12.5px; color:#64748b;">No consultation fees recorded on this slip.</div>`}
    </div>` : ''}

    <div class="footer">
      <div>Keep homeopathic medicines away from strong camphor, mint, coffee, or direct sunlight.<br>Give 30 minutes gap before/after meals.</div>
      <div class="sig-box">
        <div class="sig-line">${esc(CLINIC_INFO.doctor)}</div>
        <div>${esc(CLINIC_INFO.name)}</div>
      </div>
    </div>
  </div>
</body>
</html>`;
  }

  // ---- #8 Printable Courier Parcel Label HTML ----
  function buildCourierLabelHtml(patient) {
    const p = patient || {};
    const d = parseDispatchInfo(p['Dispatch Info']);
    const addressText = d.address || p['City'] || 'Please verify address with patient';
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Parcel Label - ${esc(p['Patient Name'] || p['Patient ID'])}</title>
<style>
  @page { size: A5 landscape; margin: 10mm; }
  body { font-family: 'Segoe UI', Arial, sans-serif; margin: 0; padding: 16px; color: #0f172a; }
  .label-card { border: 3px solid #0f172a; border-radius: 12px; padding: 20px 24px; max-width: 640px; margin: 0 auto; }
  .banner { background: #0f172a; color: #fff; text-align: center; padding: 8px 12px; font-weight: 800; font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; border-radius: 6px; margin-bottom: 14px; }
  .to-block { border: 2px dashed #475569; border-radius: 10px; padding: 14px 16px; margin-bottom: 14px; }
  .lbl { font-size: 11px; font-weight: 800; color: #64748b; text-transform: uppercase; letter-spacing: 0.08em; }
  .to-name { font-size: 22px; font-weight: 800; margin: 4px 0; color: #0f172a; }
  .to-addr { font-size: 14.5px; font-weight: 600; line-height: 1.45; white-space: pre-wrap; color: #1e293b; }
  .to-phone { font-size: 15px; font-weight: 800; color: #0284c7; margin-top: 6px; }
  .meta-row { display: flex; justify-content: space-between; font-size: 12px; color: #475569; font-weight: 700; margin-bottom: 14px; }
  .from-block { border-top: 1.5px solid #cbd5e1; padding-top: 10px; font-size: 12px; color: #334155; }
</style>
</head>
<body>
  <div class="label-card">
    <div class="banner">HOMEOPATHIC MEDICINES • HANDLE WITH CARE • NO X-RAY IF POSSIBLE</div>
    <div class="to-block">
      <div class="lbl">DELIVER TO (PATIENT ID: #${esc(p['Patient ID'] || '-')})</div>
      <div class="to-name">${esc(p['Patient Name'] || 'Patient')}</div>
      <div class="to-addr">${esc(addressText)}</div>
      <div class="to-phone">Ph: ${esc(p['Phone'] || 'N/A')}</div>
    </div>
    <div class="meta-row">
      <span>Status: ${esc(d.status || 'Dispatched')}</span>
      <span>Ref / AWB: ${esc(d.awb || 'N/A')}</span>
      <span>Date: ${esc(todayDDMMYY())}</span>
    </div>
    <div class="from-block">
      <strong>FROM: ${esc(CLINIC_INFO.name)}</strong> (${esc(CLINIC_INFO.doctor)})<br>
      ${esc(CLINIC_INFO.address)} • Ph: ${esc(CLINIC_INFO.phone)}
    </div>
  </div>
</body>
</html>`;
  }

  // ---- #14 Desk UPI QR Renderer ----
  function buildUpiUri(amount, note) {
    const cleanAmt = parseFloat(amount);
    const params = new URLSearchParams({
      pa: CLINIC_INFO.upiId,
      pn: CLINIC_INFO.upiName,
      cu: 'INR',
      tn: note || 'Noble Homoeopathy Consultation'
    });
    if (!Number.isNaN(cleanAmt) && cleanAmt > 0) {
      params.set('am', cleanAmt.toFixed(2));
    }
    return `upi://pay?${params.toString()}`;
  }

  function renderUpiQr(containerEl, amount, note) {
    if (!containerEl) return '';
    const uri = buildUpiUri(amount, note);
    if (typeof window.qrcode === 'function') {
      try {
        const qr = window.qrcode(0, 'M');
        qr.addData(uri);
        qr.make();
        containerEl.innerHTML = qr.createSvgTag({ cellSize: 5, margin: 3, scalable: true });
      } catch (_) {
        containerEl.textContent = uri;
      }
    } else {
      containerEl.textContent = uri;
    }
    return uri;
  }

  // ---- #12 Daily Cashbook Aggregator ----
  function computeCashbook(patients) {
    const list = Array.isArray(patients) ? patients : [];
    const now = new Date();
    const todayStart = startOfDay(now);
    const yesterdayStart = new Date(todayStart.getTime() - 86400000);
    const monthIdx = now.getMonth();
    const yearVal = now.getFullYear();

    let todayTotal = 0;
    let yesterdayTotal = 0;
    let monthTotal = 0;
    let todayCount = 0;
    const modeTotals = { Cash: 0, UPI: 0, Card: 0, Other: 0 };
    const todayEntries = [];

    list.forEach(p => {
      const pDate = parseDateStr(p['Date']);
      const payModes = parsePaymentModes(p['Payment Modes']);
      const total = getPatientTotalFees(p);

      if (pDate && pDate.getMonth() === monthIdx && pDate.getFullYear() === yearVal) {
        monthTotal += total;
      }

      const isToday = pDate && startOfDay(pDate).getTime() === todayStart.getTime();
      const isYesterday = pDate && startOfDay(pDate).getTime() === yesterdayStart.getTime();

      // Also check dated follow-up entries dated today on older patients
      const todayStr = todayDDMMYY();
      const followHasToday = String(p['FollowUp Notes'] || '').includes(todayStr);

      if (isToday) {
        const fee1 = parseFloat(p['Fees1']) || 0;
        const amt = fee1 > 0 ? total : total;
        todayTotal += amt;
        todayCount++;
        const m1 = payModes['1'] || 'Other';
        modeTotals[m1 in modeTotals ? m1 : 'Other'] += amt;
        todayEntries.push({
          id: p['Patient ID'],
          name: p['Patient Name'],
          amount: amt,
          mode: m1,
          tag: 'New / Reg Visit'
        });
      } else if (followHasToday) {
        // Count the latest non-empty fee slot as today's follow-up fee if present
        let lastSlot = 0;
        let lastAmt = 0;
        for (let f = 12; f >= 2; f--) {
          const val = parseFloat(p[`Fees${f}`]);
          if (!Number.isNaN(val) && val > 0) {
            lastSlot = f;
            lastAmt = val;
            break;
          }
        }
        todayCount++;
        if (lastAmt > 0) {
          todayTotal += lastAmt;
          const m = payModes[String(lastSlot)] || 'Other';
          modeTotals[m in modeTotals ? m : 'Other'] += lastAmt;
        }
        todayEntries.push({
          id: p['Patient ID'],
          name: p['Patient Name'],
          amount: lastAmt,
          mode: lastSlot ? (payModes[String(lastSlot)] || 'Other') : 'Follow-Up',
          tag: lastSlot ? `Follow-Up (Fee ${lastSlot})` : 'Follow-Up Review'
        });
      }

      if (isYesterday) {
        yesterdayTotal += total;
      }
    });

    return {
      todayStr: todayDDMMYY(),
      todayTotal,
      yesterdayTotal,
      monthTotal,
      todayCount,
      modeTotals,
      todayEntries
    };
  }

  // ---- #13 Smart Reorder Cart Formatter ----
  function getReorderCandidates(medicines) {
    const list = Array.isArray(medicines) ? medicines : [];
    return list
      .filter(m => {
        const qty = Number(m.quantity) || 0;
        const min = Number(m.minStock) || 0;
        return qty <= 0 || qty <= min;
      })
      .sort((a, b) => {
        const qa = Number(a.quantity) || 0;
        const qb = Number(b.quantity) || 0;
        if (qa !== qb) return qa - qb;
        return String(a.name || '').localeCompare(String(b.name || ''));
      });
  }

  window.NHCClinical = {
    CLINIC_INFO,
    esc,
    formatDDMMYY,
    todayDDMMYY,
    addDaysDDMMYY,
    parseDateStr,
    dayDiffFromToday,
    getPatientTotalFees,
    getNextEmptyFeeSlot,
    parsePaymentModes,
    serializePaymentModes,
    parseDispatchInfo,
    parseConstitutional,
    buildVisitTimeline,
    MATERIA_MEDICA,
    buildRxReceiptHtml,
    buildCourierLabelHtml,
    buildUpiUri,
    renderUpiQr,
    computeCashbook,
    getReorderCandidates
  };
})();
