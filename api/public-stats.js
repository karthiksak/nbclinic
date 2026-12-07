import { fetchGitHubFile, parseCSVContent } from '../lib/github-db.js';
import { parsePatientDate } from '../lib/report-builder.js';

/**
 * Public Stats API — no auth required
 * Returns aggregate, non-identifiable stats from the patient database
 * for display on the public website.
 */
export default async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate');

  const token = (process.env.GITHUB_TOKEN || '').trim();
  if (!token) {
    return res.status(200).json({ totalPatients: 0, totalCities: 0, conditionsTreated: 0, yearsActive: 1 });
  }

  try {
    const { exists, content } = await fetchGitHubFile(token, 'patients.csv');
    if (!exists) {
      return res.status(200).json({ totalPatients: 0, totalCities: 0, conditionsTreated: 0, yearsActive: 1 });
    }

    const rows = parseCSVContent(content);
    if (rows.length < 2) {
      return res.status(200).json({ totalPatients: 0, totalCities: 0, conditionsTreated: 0, yearsActive: 1 });
    }

    const headers = rows[0];
    const records = rows.slice(1).map(values => {
      const obj = {};
      headers.forEach((h, idx) => {
        obj[h] = values[idx] !== undefined ? values[idx] : '';
      });
      return obj;
    });

    const totalPatients = records.length;

    const cities = new Set(
      records
        .map(r => String(r['City'] || r.city || '').trim().toLowerCase())
        .filter(Boolean)
    );
    const totalCities = cities.size;

    const diagnosisWords = new Set();
    records.forEach(r => {
      const rawDiag = r['Diagnosis'] || r.diagnosis || '';
      if (rawDiag) {
        String(rawDiag)
          .split(/[,;\/\n]+/)
          .forEach(d => {
            const word = d.trim().toLowerCase();
            if (word.length > 2) diagnosisWords.add(word);
          });
      }
    });
    const conditionsTreated = diagnosisWords.size;

    const timestamps = records
      .map(r => {
        const parsed = parsePatientDate(r['Date'] || r.date || '');
        if (!parsed) return null;
        return Date.UTC(parsed.y, parsed.m - 1, parsed.d);
      })
      .filter(ts => ts !== null);

    let yearsActive = 1;
    if (timestamps.length > 0) {
      const earliestMs = Math.min(...timestamps);
      yearsActive = Math.max(1, Math.round((Date.now() - earliestMs) / (1000 * 60 * 60 * 24 * 365)));
    }

    return res.status(200).json({
      totalPatients,
      totalCities,
      conditionsTreated,
      yearsActive
    });
  } catch (error) {
    console.error('Public stats error:', error);
    return res.status(200).json({ totalPatients: 0, totalCities: 0, conditionsTreated: 0, yearsActive: 1 });
  }
}
