import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import path from 'node:path';
import fs from 'node:fs/promises';
import type { ShortClip, SermonProject } from '../../shared/types.js';

const execFileAsync = promisify(execFile);

export async function checkCommand(cmd: string, args: string[]): Promise<boolean> {
  try {
    await execFileAsync(cmd, args, { timeout: 5000 });
    return true;
  } catch {
    return false;
  }
}

export async function getMediaDuration(filePath: string): Promise<number> {
  try {
    const { stdout } = await execFileAsync('ffprobe', [
      '-v', 'error',
      '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1',
      filePath,
    ]);
    const dur = parseFloat(stdout.trim());
    return Number.isFinite(dur) ? dur : 60;
  } catch {
    return 60;
  }
}

/**
 * Extracts a compact mono MP3 (64kbps) so Gemini File API upload is fast even for 1GB+ videos.
 */
export async function extractCompactAudio(inputPath: string, outputPath: string): Promise<string> {
  await execFileAsync('ffmpeg', [
    '-y',
    '-i', inputPath,
    '-vn',
    '-ac', '1',
    '-ar', '16000',
    '-b:a', '48k',
    outputPath,
  ], { maxBuffer: 20 * 1024 * 1024 });
  return outputPath;
}

export async function extractAudioSegment(
  inputPath: string,
  startSec: number,
  durationSec: number,
  outputPath: string
): Promise<string> {
  await execFileAsync('ffmpeg', [
    '-y',
    '-ss', String(Math.max(0, startSec)),
    '-t', String(Math.max(1, durationSec)),
    '-i', inputPath,
    '-vn',
    '-ac', '1',
    '-ar', '16000',
    '-b:a', '48k',
    outputPath,
  ], { maxBuffer: 20 * 1024 * 1024 });
  return outputPath;
}

function formatAssTime(sec: number): string {
  const s = Math.max(0, sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const rem = s % 60;
  const cs = Math.floor((rem - Math.floor(rem)) * 100);
  return `${h}:${String(m).padStart(2, '0')}:${String(Math.floor(rem)).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function hexToAssColor(hex: string): string {
  // #RRGGBB -> &H00BBGGRR
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return '&H00FFFFFF';
  const r = clean.slice(0, 2);
  const g = clean.slice(2, 4);
  const b = clean.slice(4, 6);
  return `&H00${b}${g}${r}`.toUpperCase();
}

function escapeAssText(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\n/g, '\\N').replace(/\{/g, '\\{').replace(/\}/g, '\\}');
}

function getTemplateColors(template: ShortClip['style']['template']) {
  switch (template) {
    case 'white':
      return { bg: 'white', titleColor: '&H001E293B', verseColor: '&H0064748B', subColor: '&H000F172A', subOutline: '&H00FFFFFF' };
    case 'cinema':
      return { bg: 'black', titleColor: '&H00F8FAFC', verseColor: '&H00CBD5E1', subColor: '&H00FFFFFF', subOutline: '&H00000000' };
    case 'coral':
      return { bg: '0x7C2D12', titleColor: '&H00FEF3C7', verseColor: '&H00FDBA74', subColor: '&H00FFFFFF', subOutline: '&H001C1917' };
    case 'basic':
    default:
      return { bg: '0x0F172A', titleColor: '&H00FFFFFF', verseColor: '&H0094A3B8', subColor: '&H00FFFFFF', subOutline: '&H00000000' };
  }
}

/**
 * Generates an ASS subtitle file for Title, Bible Verse, and Captions on a 1080x1920 canvas.
 */
async function createAssFile(clip: ShortClip, assPath: string): Promise<void> {
  const duration = Math.max(1, clip.endTime - clip.startTime);
  const colors = getTemplateColors(clip.style.template);
  const highlightAss = hexToAssColor(clip.style.highlightColor || '#FACC15');
  const captionColorAss = clip.style.captionColor ? hexToAssColor(clip.style.captionColor) : colors.subColor;
  const isWin = process.platform === 'win32';
  const fontName =
    clip.style.fontStyle === 'noto-serif'
      ? isWin ? 'Batang' : 'Noto Serif CJK KR'
      : clip.style.fontStyle === 'gowun-batang'
        ? isWin ? 'Malgun Gothic' : 'Noto Serif CJK KR'
        : isWin ? 'Malgun Gothic' : 'Noto Sans CJK KR';

  const isLandscape = clip.style.aspectRatio === '16:9';
  const resX = isLandscape ? 1920 : 1080;
  const resY = isLandscape ? 1080 : 1920;

  const assTitleSize = Math.round((clip.style.titleFontSize ?? 18) * (isLandscape ? 4.8 : 5.4));
  const assCaptionSize = Math.round((clip.style.captionFontSize ?? 15) * (isLandscape ? 4.5 : 5.2));
  const assSpacing = Math.round((clip.style.letterSpacing ?? 0) * 4);
  const assMarginV = Math.round(((clip.style.captionBottom ?? 18) / 100) * resY);
  const assTitleMarginV = Math.round(((clip.style.titleTop ?? 8) / 100) * resY);
  const assVerseMarginV = assTitleMarginV + Math.round(assTitleSize * 2.0);

  const lines: string[] = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${resX}`,
    `PlayResY: ${resY}`,
    'WrapStyle: 1',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: Title,${fontName},${assTitleSize},${highlightAss},&H00FFFFFF,${colors.subOutline},&H80000000,-1,0,0,0,100,100,0,0,1,4,2,8,80,80,${assTitleMarginV},1`,
    `Style: Verse,${fontName},40,${colors.verseColor},&H00FFFFFF,${colors.subOutline},&H80000000,0,0,0,0,100,100,0,0,1,2,1,8,80,80,${assVerseMarginV},1`,
    `Style: Caption,${fontName},${assCaptionSize},${captionColorAss},&H00FFFFFF,${colors.subOutline},&H80000000,-1,0,0,0,100,100,${assSpacing},0,1,4,2,2,80,80,${assMarginV},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  const endAss = formatAssTime(duration);
  if (clip.style.showTitle && clip.title.trim()) {
    lines.push(`Dialogue: 0,0:00:00.00,${endAss},Title,,0,0,0,,${escapeAssText(clip.title.trim())}`);
  }
  if (clip.style.showVerse && clip.verse.trim()) {
    lines.push(`Dialogue: 0,0:00:00.00,${endAss},Verse,,0,0,0,,${escapeAssText(clip.verse.trim())}`);
  }
  if (clip.style.showCaptions) {
    const sortedSubs = [...clip.subtitles].filter((s) => s.text.trim()).sort((a, b) => a.start - b.start);
    for (let i = 0; i < sortedSubs.length; i++) {
      const sub = sortedSubs[i];
      const nextSub = sortedSubs[i + 1];
      const st = formatAssTime(i === 0 && clip.style.keepCaption ? 0 : sub.start);
      const rawEnd = clip.style.keepCaption ? (nextSub ? nextSub.start : duration) : sub.end;
      const en = formatAssTime(Math.min(duration, Math.max(sub.start + 0.5, rawEnd)));
      lines.push(`Dialogue: 0,${st},${en},Caption,,0,0,0,,${escapeAssText(sub.text.trim())}`);
    }
  }

  await fs.writeFile(assPath, '\uFEFF' + lines.join('\r\n'), 'utf8');
}

function computeKeptSegments(
  duration: number,
  deletedRanges?: { start: number; end: number }[]
): { start: number; end: number }[] {
  if (!deletedRanges || deletedRanges.length === 0) {
    return [{ start: 0, end: duration }];
  }
  const sorted = [...deletedRanges]
    .map((r) => ({ start: Math.max(0, r.start), end: Math.min(duration, r.end) }))
    .filter((r) => r.end > r.start)
    .sort((a, b) => a.start - b.start);

  const kept: { start: number; end: number }[] = [];
  let cursor = 0;
  for (const r of sorted) {
    if (r.start > cursor + 0.05) {
      kept.push({ start: cursor, end: r.start });
    }
    cursor = Math.max(cursor, r.end);
  }
  if (duration > cursor + 0.05) {
    kept.push({ start: cursor, end: duration });
  }
  return kept.length > 0 ? kept : [{ start: 0, end: duration }];
}

export async function exportShortVideo(
  project: SermonProject,
  clip: ShortClip,
  outputPath: string,
  tempDir: string,
  customImagePath?: string
): Promise<string> {
  const rawDuration = Math.max(1, clip.endTime - clip.startTime);
  const keptSegments = computeKeptSegments(rawDuration, clip.deletedRanges);
  const finalDuration = keptSegments.reduce((acc, s) => acc + (s.end - s.start), 0);

  const assPath = path.join(tempDir, `${clip.id}.ass`);
  await createAssFile(clip, assPath);

  // Escape path for FFmpeg ass filter on Windows: C:/path -> C\\:/path
  const assFilterPath = assPath.replace(/\\/g, '/').replace(/^([A-Za-z]):/, '$1\\:');
  const colors = getTemplateColors(clip.style.template);
  const bgImage = customImagePath || project.imagePath;

  const isLandscape = clip.style.aspectRatio === '16:9';
  // Use 720p on Linux cloud (e.g. Render 512MB RAM) to prevent OOM & render 4x faster; 1080p on local Windows PC
  const isCloud = process.platform !== 'win32';
  const outW = isLandscape ? (isCloud ? 1280 : 1920) : (isCloud ? 720 : 1080);
  const outH = isLandscape ? (isCloud ? 720 : 1080) : (isCloud ? 1280 : 1920);
  const vPreset = isCloud ? 'ultrafast' : 'fast';

  const hasCuts = keptSegments.length > 1 || (keptSegments.length === 1 && (keptSegments[0].start > 0.05 || keptSegments[0].end < rawDuration - 0.05));
  const useWarmAudio = clip.style.warmAudio ?? true;
  const warmAudioFilter = 'highpass=f=85,lowpass=f=7500,equalizer=f=3500:t=q:w=1.5:g=-4,equalizer=f=220:t=q:w=1.2:g=3,dynaudnorm';

  const args: string[] = ['-y', '-threads', isCloud ? '1' : '0'];

  if (project.mediaType === 'audio') {
    // Build audio filter (trim+concat if there are deletedRanges)
    const audioConcatFilter = hasCuts
      ? keptSegments
          .map((s, i) => `[1:a]atrim=start=${s.start}:end=${s.end},asetpts=PTS-STARTPTS[a${i}]`)
          .join(';') +
        `;${keptSegments.map((_, i) => `[a${i}]`).join('')}concat=n=${keptSegments.length}:v=0:a=1${useWarmAudio ? `[ac];[ac]${warmAudioFilter}[aout]` : '[aout]'}`
      : null;

    if (bgImage) {
      args.push(
        '-loop', '1',
        '-framerate', '5',
        '-t', String(finalDuration),
        '-i', bgImage,
        '-ss', String(clip.startTime),
        '-t', String(rawDuration),
        '-i', project.mediaPath
      );
      if (audioConcatFilter) {
        args.push(
          '-filter_complex',
          `[0:v]scale=${outW}:${outH}:force_original_aspect_ratio=increase,crop=${outW}:${outH},eq=brightness=-0.08,ass='${assFilterPath}'[vout];${audioConcatFilter}`,
          '-map', '[vout]',
          '-map', '[aout]'
        );
      } else {
        args.push(
          '-vf', `scale=${outW}:${outH}:force_original_aspect_ratio=increase,crop=${outW}:${outH},eq=brightness=-0.08,ass='${assFilterPath}'`
        );
        if (useWarmAudio) args.push('-af', warmAudioFilter);
      }
      args.push('-c:v', 'libx264', '-preset', vPreset, '-tune', 'stillimage', '-r', '5', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-shortest', outputPath);
    } else {
      args.push(
        '-f', 'lavfi',
        '-i', `color=c=${colors.bg}:s=${outW}x${outH}:d=${finalDuration}:r=5`,
        '-ss', String(clip.startTime),
        '-t', String(rawDuration),
        '-i', project.mediaPath
      );
      if (audioConcatFilter) {
        args.push(
          '-filter_complex',
          `[0:v]ass='${assFilterPath}'[vout];${audioConcatFilter}`,
          '-map', '[vout]',
          '-map', '[aout]'
        );
      } else {
        args.push('-vf', `ass='${assFilterPath}'`);
        if (useWarmAudio) args.push('-af', warmAudioFilter);
      }
      args.push('-c:v', 'libx264', '-preset', vPreset, '-tune', 'stillimage', '-r', '5', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-shortest', outputPath);
    }
  } else {
    const baseVf =
      clip.style.template === 'cinema' || clip.style.template === 'white'
        ? `scale=${outW}:${outH}:force_original_aspect_ratio=decrease,pad=${outW}:${outH}:(ow-iw)/2:(oh-ih)/2:color=${colors.bg}`
        : `scale=${outW}:${outH}:force_original_aspect_ratio=increase,crop=${outW}:${outH}`;

    args.push('-ss', String(clip.startTime), '-t', String(rawDuration), '-i', project.mediaPath);

    if (hasCuts) {
      const segFilters = keptSegments
        .map(
          (s, i) =>
            `[0:v]trim=start=${s.start}:end=${s.end},setpts=PTS-STARTPTS[v${i}];[0:a]atrim=start=${s.start}:end=${s.end},asetpts=PTS-STARTPTS[a${i}]`
        )
        .join(';');
      const concatInputs = keptSegments.map((_, i) => `[v${i}][a${i}]`).join('');
      args.push(
        '-filter_complex',
        `${segFilters};${concatInputs}concat=n=${keptSegments.length}:v=1:a=1[vc]${useWarmAudio ? `[ac];[ac]${warmAudioFilter}[aout]` : '[aout]'};[vc]${baseVf},ass='${assFilterPath}'[vout]`,
        '-map', '[vout]',
        '-map', '[aout]'
      );
    } else {
      args.push('-vf', `${baseVf},ass='${assFilterPath}'`);
      if (useWarmAudio) args.push('-af', warmAudioFilter);
    }

    args.push('-c:v', 'libx264', '-preset', vPreset, '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '192k', outputPath);
  }

  await execFileAsync('ffmpeg', args, { maxBuffer: 50 * 1024 * 1024 });
  return outputPath;
}
