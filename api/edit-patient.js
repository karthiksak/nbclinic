export default async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'DELETE') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const authHeader = req.headers.authorization;
  if (!authHeader || authHeader !== 'Bearer mock-secure-token-12345') {
    return res.status(401).json({ error: 'Unauthorized Access' });
  }

  const token = process.env.GITHUB_TOKEN;
  if (!token) {
    return res.status(400).json({ error: 'Missing Setup! Vercel Environment Variable GITHUB_TOKEN is not configured.' });
  }

  const isDelete = req.method === 'DELETE' || req.query?.action === 'delete' || req.body?.action === 'delete';

  const {
      id, date, name, age, gender, occup, city, diagnosis, 
      notes, followUp, fees1, fees2, fees3, fees4, fees5, fees6, fees7, fees8
  } = req.body || {};

  if (isDelete) {
    if (!id) return res.status(400).json({ error: 'Missing Patient ID' });
  } else {
    if (!id || !name || !diagnosis) return res.status(400).json({ error: 'Missing critical fields' });
  }

  const repo = 'karthiksak/nbclinic-patients';
  const filePath = 'patients.csv';
  const url = `https://api.github.com/repos/${repo}/contents/${filePath}`;

  try {
    // 1. Get current file sha and content
    const getRes = await fetch(url, {
        headers: { 'Authorization': `Bearer ${token}`, 'User-Agent': 'Vercel-Serverless' }
    });
    
    if (!getRes.ok) throw new Error('Failed to read from GitHub');
    const getJson = await getRes.json();
    const sha = getJson.sha;
    const currentContent = Buffer.from(getJson.content, 'base64').toString('utf8');
    let lines = currentContent.split(/\r?\n/);

    let newContent;
    let commitMsg;

    if (isDelete) {
      const initialCount = lines.length;
      const newLines = lines.filter((line, index) => {
          if (index === 0) return true;
          if (line.trim() === '') return false;
          return !(line.startsWith(`${id},`) || line.startsWith(`"${id}",`));
      });

      if (newLines.length === initialCount) {
         return res.status(404).json({ error: 'Patient ID not found in database. Cannot delete.' });
      }
      newContent = newLines.join('\n');
      commitMsg = `Admin: DELETED patient ${name || id} via Tracker Module`;
    } else {
      // Escape logic for CSV appending - Exactly 18 columns matching patients.csv
      const cleanCols = [
          id, date, name, age, gender, occup, city, diagnosis, 
          notes, followUp, fees1, fees2, fees3, fees4, fees5, fees6, fees7, fees8
      ].map(c => {
            let val = c ? String(c).trim() : '';
            val = val.replace(/"/g, '""');
            if (val.includes(',') || val.includes('\n')) {
                val = `"${val}"`;
            }
            return val;
      });
      const newRow = cleanCols.join(',');

      let updated = false;
      for (let i = 1; i < lines.length; i++) {
          if (lines[i].startsWith(`${id},`) || lines[i].startsWith(`"${id}",`)) {
              lines[i] = newRow;
              updated = true;
              break;
          }
      }

      if (!updated) {
         return res.status(404).json({ error: 'Patient ID not found in database. Cannot edit.' });
      }
      newContent = lines.join('\n');
      commitMsg = `Admin: EDITED patient ${name} via Tracker Module`;
    }

    const newContentBase64 = Buffer.from(newContent, 'utf8').toString('base64');
    
    // 3. Put updated file via GitHub API to trigger Vercel deploy implicitly
    const putRes = await fetch(url, {
        method: 'PUT',
        headers: { 
            'Authorization': `Bearer ${token}`, 
            'Content-Type': 'application/json',
            'User-Agent': 'Vercel-Serverless'
        },
        body: JSON.stringify({
            message: commitMsg,
            content: newContentBase64,
            sha: sha,
            branch: 'main'
        })
    });
    
    if (!putRes.ok) throw new Error('Failed to commit to GitHub');
    
    res.status(200).json({ success: true, message: isDelete ? 'Deleted Successfully' : 'Updated Successfully' });

  } catch (error) {
    console.error("GitHub API Error:", error);
    res.status(500).json({ error: 'Cloud Sync Failed. Ensure GitHub Token has repo scope context.' });
  }
}
