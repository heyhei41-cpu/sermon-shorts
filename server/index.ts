import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs/promises';
import crypto from 'node:crypto';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { SermonProject, ShortClip } from '../shared/types.js';
import { checkCommand, extractAudioSegment, extractCompactAudio, exportShortVideo, getMediaDuration } from './services/ffmpeg.js';
import { analyzeSermonWithGemini, createDemoClips, transcribeSegmentWithGemini } from './services/gemini.js';

const execFileAsync = promisify(execFile);

const app = express();
const PORT = Number(process.env.PORT) || 3001;
const ROOT_DIR = process.cwd();
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT_DIR, 'data');
const UPLOADS_DIR = path.join(DATA_DIR, 'uploads');
const EXPORTS_DIR = path.join(DATA_DIR, 'exports');
const TEMP_DIR = path.join(DATA_DIR, 'temp');
const PROJECTS_FILE = path.join(DATA_DIR, 'projects.json');

await fs.mkdir(UPLOADS_DIR, { recursive: true });
await fs.mkdir(EXPORTS_DIR, { recursive: true });
await fs.mkdir(TEMP_DIR, { recursive: true });

app.use(cors());
app.use(express.json({ limit: '10mb' }));

// Optional personal password lock (enabled when APP_PASSWORD env var is set)
app.get('/api/auth/status', (req, res) => {
  const requiredPw = process.env.APP_PASSWORD?.trim();
  if (!requiredPw) {
    res.json({ locked: false, authorized: true });
    return;
  }
  const provided = String(req.headers['x-app-password'] || '');
  res.json({ locked: true, authorized: provided === requiredPw });
});

app.post('/api/auth/login', (req, res) => {
  const requiredPw = process.env.APP_PASSWORD?.trim();
  const provided = String(req.body?.password || '');
  if (!requiredPw || provided === requiredPw) {
    res.json({ ok: true });
  } else {
    res.status(401).json({ error: '비밀번호가 올바르지 않습니다.' });
  }
});

app.use('/api', (req, res, next) => {
  const requiredPw = process.env.APP_PASSWORD?.trim();
  if (!requiredPw || req.path.startsWith('/auth/') || req.path.startsWith('/download/')) {
    next();
    return;
  }
  const provided = String(req.headers['x-app-password'] || '');
  if (provided !== requiredPw) {
    res.status(401).json({ error: '접속 비밀번호가 필요합니다.' });
    return;
  }
  next();
});

app.use('/media/uploads', express.static(UPLOADS_DIR));
app.use('/media/exports', express.static(EXPORTS_DIR));

app.get('/api/download/:fileName', (req, res) => {
  const safeName = path.basename(req.params.fileName);
  const filePath = path.join(EXPORTS_DIR, safeName);
  res.download(filePath, safeName);
});

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname) || '.bin';
    cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 4 * 1024 * 1024 * 1024 }, // 4GB
});

async function loadProjects(): Promise<SermonProject[]> {
  try {
    const raw = await fs.readFile(PROJECTS_FILE, 'utf8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

async function saveProjects(projects: SermonProject[]): Promise<void> {
  await fs.writeFile(PROJECTS_FILE, JSON.stringify(projects, null, 2), 'utf8');
}

function isAudioExt(filename: string): boolean {
  const ext = path.extname(filename).toLowerCase();
  return ['.mp3', '.wav', '.m4a', '.aac', '.ogg', '.flac'].includes(ext);
}

// Health & environment status
app.get('/api/health', async (_req, res) => {
  const [ffmpeg, ytDlp] = await Promise.all([
    checkCommand('ffmpeg', ['-version']),
    checkCommand('yt-dlp', ['--version']),
  ]);
  const nets = os.networkInterfaces();
  const localIps: string[] = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      if (net.family === 'IPv4' && !net.internal) {
        localIps.push(net.address);
      }
    }
  }
  res.json({
    ffmpeg,
    ytDlp,
    hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()),
    localIps,
  });
});

// Save Gemini API key locally to .env
app.post('/api/settings/api-key', async (req, res) => {
  const apiKey = String(req.body?.apiKey || '').trim();
  process.env.GEMINI_API_KEY = apiKey;
  const envPath = path.join(ROOT_DIR, '.env');
  await fs.writeFile(envPath, `GEMINI_API_KEY=${apiKey}\nPORT=${PORT}\n`, 'utf8');
  res.json({ ok: true, hasGeminiKey: Boolean(apiKey) });
});

// List projects
app.get('/api/projects', async (_req, res) => {
  const projects = await loadProjects();
  res.json(projects);
});

// Delete a single project
app.delete('/api/projects/:id', async (req, res) => {
  const projects = await loadProjects();
  const next = projects.filter((p) => p.id !== req.params.id);
  await saveProjects(next);
  res.json({ ok: true, projects: next });
});

// Delete all projects
app.delete('/api/projects', async (_req, res) => {
  await saveProjects([]);
  res.json({ ok: true, projects: [] });
});

// Upload video or audio (+ optional background image)
app.post(
  '/api/upload',
  upload.fields([
    { name: 'media', maxCount: 1 },
    { name: 'image', maxCount: 1 },
  ]),
  async (req, res) => {
    try {
      const files = req.files as { [fieldname: string]: Express.Multer.File[] };
      const mediaFile = files?.media?.[0];
      const imageFile = files?.image?.[0];

      if (!mediaFile) {
        res.status(400).json({ error: '영상 또는 오디오(MP3) 파일을 선택해 주세요.' });
        return;
      }

      const originalName = Buffer.from(mediaFile.originalname, 'latin1').toString('utf8');
      const mediaType = isAudioExt(originalName) || mediaFile.mimetype.startsWith('audio/') ? 'audio' : 'video';
      const duration = await getMediaDuration(mediaFile.path);

      const project: SermonProject = {
        id: crypto.randomUUID(),
        name: originalName,
        mediaType,
        mediaUrl: `/media/uploads/${mediaFile.filename}`,
        mediaPath: mediaFile.path,
        imageUrl: imageFile ? `/media/uploads/${imageFile.filename}` : undefined,
        imagePath: imageFile ? imageFile.path : undefined,
        duration,
        fileSize: mediaFile.size,
        createdAt: new Date().toISOString(),
        clips: [],
      };

      const projects = await loadProjects();
      projects.unshift(project);
      await saveProjects(projects);

      res.json(project);
    } catch (err: any) {
      res.status(500).json({ error: err?.message || '업로드 중 오류가 발생했습니다.' });
    }
  }
);

// Upload/replace background image for project or clip
app.post('/api/projects/:id/image', upload.single('image'), async (req, res) => {
  try {
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: '이미지 파일을 선택해 주세요.' });
      return;
    }
    const projects = await loadProjects();
    const project = projects.find((p) => p.id === req.params.id);
    if (!project) {
      res.status(404).json({ error: '프로젝트를 찾을 수 없습니다.' });
      return;
    }

    project.imageUrl = `/media/uploads/${file.filename}`;
    project.imagePath = file.path;
    await saveProjects(projects);
    res.json(project);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || '이미지 업로드 실패' });
  }
});

// Download YouTube link via yt-dlp
app.post('/api/youtube', async (req, res) => {
  try {
    const url = String(req.body?.url || '').trim();
    if (!url) {
      res.status(400).json({ error: 'YouTube URL을 입력해 주세요.' });
      return;
    }

    const hasYtDlp = await checkCommand('yt-dlp', ['--version']);
    if (!hasYtDlp) {
      res.status(400).json({
        error: 'PC에 yt-dlp가 설치되어 있지 않습니다. 터미널에서 "winget install yt-dlp.yt-dlp" 실행 후 앱을 다시 시작해 주세요.',
      });
      return;
    }

    const id = crypto.randomUUID();
    const outFile = path.join(UPLOADS_DIR, `yt-${id}.mp4`);

    await execFileAsync(
      'yt-dlp',
      ['-f', 'bestvideo[ext=mp4]+bestaudio[ext=m4a]/best[ext=mp4]/best', '--merge-output-format', 'mp4', '-o', outFile, url],
      { maxBuffer: 20 * 1024 * 1024 }
    );

    const stat = await fs.stat(outFile);
    const duration = await getMediaDuration(outFile);

    const project: SermonProject = {
      id,
      name: `YouTube 설교 (${id.slice(0, 6)}).mp4`,
      mediaType: 'video',
      mediaUrl: `/media/uploads/yt-${id}.mp4`,
      mediaPath: outFile,
      duration,
      fileSize: stat.size,
      createdAt: new Date().toISOString(),
      clips: [],
    };

    const projects = await loadProjects();
    projects.unshift(project);
    await saveProjects(projects);

    res.json(project);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'YouTube 다운로드 중 오류가 발생했습니다.' });
  }
});

// Analyze with Gemini AI (or demo clips if no key)
app.post('/api/projects/:id/analyze', async (req, res) => {
  try {
    const projects = await loadProjects();
    const project = projects.find((p) => p.id === req.params.id);
    if (!project) {
      res.status(404).json({ error: '프로젝트를 찾을 수 없습니다.' });
      return;
    }

    const direction = String(req.body?.direction || '').trim();
    const subtitleMode = req.body?.subtitleMode === 'key' ? 'key' : 'full';
    const append = Boolean(req.body?.append);
    const apiKey = process.env.GEMINI_API_KEY?.trim();

    let generatedClips: ShortClip[];
    let usedDemo = false;

    if (!apiKey) {
      generatedClips = createDemoClips(project.duration);
      usedDemo = true;
    } else {
      const compactAudioPath = path.join(TEMP_DIR, `${project.id}-compact.mp3`);
      await extractCompactAudio(project.mediaPath, compactAudioPath);
      generatedClips = await analyzeSermonWithGemini(apiKey, compactAudioPath, project.duration, direction, subtitleMode);
      await fs.unlink(compactAudioPath).catch(() => {});

      // Stage 2: Slice each clip's exact audio segment and re-transcribe from 0.0s for accurate subtitle sync
      for (const clip of generatedClips) {
        try {
          const clipDur = Math.max(5, clip.endTime - clip.startTime);
          const segPath = path.join(TEMP_DIR, `sync-${clip.id}.mp3`);
          await extractAudioSegment(project.mediaPath, clip.startTime, clipDur, segPath);
          const accurateSubs = await transcribeSegmentWithGemini(apiKey, segPath, 0, clipDur);
          await fs.unlink(segPath).catch(() => {});
          if (accurateSubs.length > 0) {
            clip.subtitles = accurateSubs;
          }
        } catch {
          // Keep stage-1 subtitles if segment transcription fails
        }
      }
    }

    project.clips = append ? [...project.clips, ...generatedClips] : generatedClips;
    await saveProjects(projects);

    res.json({ project, usedDemo });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || 'AI 분석 중 오류가 발생했습니다.' });
  }
});

// Update a clip (title, subtitles, trim, style)
app.put('/api/projects/:id/clips/:clipId', async (req, res) => {
  try {
    const projects = await loadProjects();
    const project = projects.find((p) => p.id === req.params.id);
    if (!project) {
      res.status(404).json({ error: '프로젝트를 찾을 수 없습니다.' });
      return;
    }
    const idx = project.clips.findIndex((c) => c.id === req.params.clipId);
    if (idx === -1) {
      res.status(404).json({ error: '클립을 찾을 수 없습니다.' });
      return;
    }

    project.clips[idx] = { ...project.clips[idx], ...req.body, id: req.params.clipId };
    // Move recently edited project to top
    const reordered = [project, ...projects.filter((p) => p.id !== project.id)];
    await saveProjects(reordered);
    res.json(project.clips[idx]);
  } catch (err: any) {
    res.status(500).json({ error: err?.message || '저장 실패' });
  }
});

// Export clip to 9:16 MP4 via FFmpeg
app.post('/api/projects/:id/clips/:clipId/export', async (req, res) => {
  try {
    const projects = await loadProjects();
    const project = projects.find((p) => p.id === req.params.id);
    if (!project) {
      res.status(404).json({ error: '프로젝트를 찾을 수 없습니다.' });
      return;
    }
    const clip = project.clips.find((c) => c.id === req.params.clipId);
    if (!clip) {
      res.status(404).json({ error: '클립을 찾을 수 없습니다.' });
      return;
    }

    const fileName = `short-${clip.id.slice(0, 8)}-${Date.now()}.mp4`;
    const outPath = path.join(EXPORTS_DIR, fileName);

    await exportShortVideo(project, clip, outPath, TEMP_DIR);

    clip.exportedUrl = `/api/download/${fileName}`;
    await saveProjects(projects);

    res.json({ exportedUrl: clip.exportedUrl, fileName });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || '영상 내보내기(FFmpeg) 실패' });
  }
});

// Auto-transcribe remaining/extended audio segment for a clip
app.post('/api/projects/:id/clips/:clipId/transcribe-more', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(400).json({ error: 'Gemini API 키를 먼저 설정해 주세요.' });
      return;
    }

    const projects = await loadProjects();
    const project = projects.find((p) => p.id === req.params.id);
    if (!project) {
      res.status(404).json({ error: '프로젝트를 찾을 수 없습니다.' });
      return;
    }
    const clip = project.clips.find((c) => c.id === req.params.clipId);
    if (!clip) {
      res.status(404).json({ error: '클립을 찾을 수 없습니다.' });
      return;
    }

    const startTime = Number(req.body?.startTime ?? clip.startTime);
    const fromRelSec = Math.max(0, Number(req.body?.fromRelSec ?? 0));
    const toRelSec = Math.max(fromRelSec + 1, Number(req.body?.toRelSec ?? (clip.endTime - startTime)));
    const segDur = Math.max(1, toRelSec - fromRelSec);

    const segPath = path.join(TEMP_DIR, `seg-${clip.id}-${Date.now()}.mp3`);
    await extractAudioSegment(project.mediaPath, startTime + fromRelSec, segDur, segPath);
    const newSubs = await transcribeSegmentWithGemini(apiKey, segPath, fromRelSec, segDur);
    await fs.unlink(segPath).catch(() => {});

    res.json({ subtitles: newSubs });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || '음성 자막 자동 생성 실패' });
  }
});

// Distill current clip's full subtitles into 3~5 impactful core point captions
app.post('/api/projects/:id/clips/:clipId/summarize-captions', async (req, res) => {
  try {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) {
      res.status(400).json({ error: 'Gemini API 키를 먼저 설정해 주세요.' });
      return;
    }
    const subtitles = Array.isArray(req.body?.subtitles) ? req.body.subtitles : [];
    if (subtitles.length === 0) {
      res.status(400).json({ error: '변환할 자막이 없습니다.' });
      return;
    }

    const { GoogleGenAI, Type } = await import('@google/genai');
    const ai = new GoogleGenAI({ apiKey });
    const prompt = `아래는 설교 쇼츠의 전체 자막 목록입니다.
이 중에서 성도들에게 가장 은혜롭고 임팩트 있는 **핵심 포인트 3~5개만** 엄선해 주세요.
각 핵심 포인트는 원래의 정확한 start, end 시간(초)을 유지하되, 문장은 10~20자 내외의 깔끔한 핵심 문구로 다듬어 주세요.

자막 목록:
${JSON.stringify(subtitles.map((s: any) => ({ start: s.start, end: s.end, text: s.text })))}`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: prompt,
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            subtitles: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  start: { type: Type.NUMBER },
                  end: { type: Type.NUMBER },
                  text: { type: Type.STRING },
                },
                required: ['start', 'end', 'text'],
              },
            },
          },
          required: ['subtitles'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{"subtitles":[]}');
    const keySubs = (parsed.subtitles || []).map((s: any) => ({
      id: crypto.randomUUID(),
      start: Number(s.start) || 0,
      end: Number(s.end) || 3,
      text: String(s.text || '').trim(),
    }));

    res.json({ subtitles: keySubs });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || '핵심 자막 변환 실패' });
  }
});

// Serve built frontend in production (Docker / Render / Railway)
const DIST_DIR = path.join(ROOT_DIR, 'dist');
app.use(express.static(DIST_DIR));
app.get('*', (req, res, next) => {
  if (req.path.startsWith('/api') || req.path.startsWith('/media')) {
    next();
    return;
  }
  res.sendFile(path.join(DIST_DIR, 'index.html'), (err) => {
    if (err) next();
  });
});

app.listen(PORT, '0.0.0.0', () => {
  console.log(`Sermon Shorts Server running on http://0.0.0.0:${PORT}`);
});
