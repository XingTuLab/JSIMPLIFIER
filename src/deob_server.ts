import express, { Request, Response } from 'express';
import { deobfuscateFile } from './commands/deobfuscate.js';
import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
app.use(express.json());

const progressFile = path.resolve(__dirname, '../progress.json');

async function updateProgress(filePath: string, status: string) {
  let progress: Record<string, string> = {};
  try {
    const data = await fs.readFile(progressFile, 'utf-8');
    progress = JSON.parse(data);
  } catch {}
  progress[filePath] = status;
  await fs.writeFile(progressFile, JSON.stringify(progress, null, 2), 'utf-8');
}

const errorLogFolder = 'C:\\Users\\54958\\OneDrive\\Desktop\\2043-samples\\error_2043';

async function logNodeError(filePath: string, error: any) {
  const fileName = path.basename(filePath);
  const errorLogFile = path.join(errorLogFolder, `${fileName}_error_log.txt`);
  const msg = `[${new Date().toISOString()}] ${error?.stack || error?.message || String(error)}\n`;
  try {
    await fs.mkdir(errorLogFolder, { recursive: true });
    await fs.appendFile(errorLogFile, msg, 'utf-8');
  } catch (e) {
    console.error('Failed to write node error log:', errorLogFile, e);
  }
}

app.post('/deobfuscate', (req: Request, res: Response) => {
  const { filePath } = req.body;
  if (!filePath) {
    return res.status(400).json({ error: 'filePath is required' });
  }
  res.json({ success: true }); // Respond immediately

  // Mark as processing
  updateProgress(filePath, 'processing').catch(() => {});

  // Process asynchronously in background
  deobfuscateFile(filePath, {})
    .then(() => updateProgress(filePath, 'done'))
    .catch(e => {
      updateProgress(filePath, 'error').catch(() => {});
      console.error('deobfuscateFile error:', filePath, e);
      logNodeError(filePath, e).catch(() => {});
    });
});

app.get('/progress', async (req: Request, res: Response) => {
  try {
    const data = await fs.readFile(progressFile, 'utf-8');
    res.json(JSON.parse(data));
  } catch {
    res.json({});
  }
});

const port = 3000;
app.listen(port, () => {
  console.log(`Deobfuscate HTTP server listening on port ${port}`);
}); 