import fs from 'node:fs';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import JSZip from 'jszip';

const PBIVIZ_FILENAME = 'genieChatA9F4E2C1B8D74F63902E5C11A4D8B301.1.0.2.0.pbiviz';
const SOURCE_FILES = [
  'package.json',
  'pbiviz.json',
  'capabilities.json',
  'tsconfig.json',
  'README.md',
  'assets/icon.png',
  'style/visual.less',
  'src/types.ts',
  'src/genieClient.ts',
  'src/visual.ts',
  `dist/${PBIVIZ_FILENAME}`,
];

export function attachPbivizRoutes(app: Express, baseDir: string): void {
  const projectDir = path.resolve(baseDir, 'genie-chat-pbiviz');
  const pbivizPath = path.resolve(projectDir, 'dist', PBIVIZ_FILENAME);
  const previewPath = path.resolve(baseDir, 'public', 'genie-chat-preview.html');

  app.get('/', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.sendFile(previewPath);
  });

  app.get('/api/pbiviz/download', (_req: Request, res: Response) => {
    if (!fs.existsSync(pbivizPath)) {
      res.status(404).json({ error: 'Arquivo .pbiviz não encontrado.' });
      return;
    }
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', 'attachment; filename="GenieChat.pbiviz"');
    res.sendFile(pbivizPath);
  });

  app.get('/api/pbiviz/source-zip', async (_req: Request, res: Response) => {
    try {
      const zip = new JSZip();
      for (const relPath of SOURCE_FILES) {
        const resolved = path.resolve(projectDir, relPath);
        if (!resolved.startsWith(projectDir + path.sep)) continue;
        if (!fs.existsSync(resolved)) continue;
        zip.file(`genie-chat-pbiviz/${relPath}`, fs.readFileSync(resolved));
      }
      const buffer = await zip.generateAsync({ type: 'nodebuffer' });
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', 'attachment; filename="genie-chat-pbiviz-codigo.zip"');
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'Erro ao gerar arquivo ZIP do código-fonte.' });
    }
  });
}
