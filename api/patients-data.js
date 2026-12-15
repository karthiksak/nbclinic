import { applyCors, requirePortalAuth } from '../lib/auth.js';
import { fetchGitHubFile, parseCSVContent } from '../lib/github-db.js';

export default async function handler(req, res) {
  if (applyCors(req, res)) return;
  if (!requirePortalAuth(req, res)) return;

  const token = (process.env.GITHUB_TOKEN || '').trim();
  if (!token) {
    return res.status(400).json({ error: 'Missing Setup! GITHUB_TOKEN not configured in Vercel.' });
  }

  try {
    const { exists, content } = await fetchGitHubFile(token, 'patients.csv');
    if (!exists) return res.status(200).json([]);

    const rows = parseCSVContent(content);
    if (rows.length < 2) return res.status(200).json([]);

    const headers = rows[0];
    const results = rows.slice(1).map(values => {
      const obj = {};
      headers.forEach((h, idx) => {
        obj[h] = values[idx] !== undefined ? values[idx] : '';
      });
      return obj;
    });

    return res.status(200).json(results);
  } catch (error) {
    console.error('GitHub API Read Error:', error);
    return res.status(500).json({ error: 'Failed to securely read the database from GitHub.' });
  }
}
