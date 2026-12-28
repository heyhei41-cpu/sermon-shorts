import { GoogleGenAI, Type } from '@google/genai';
import crypto from 'node:crypto';
import type { ShortClip } from '../../shared/types.js';

export function createDemoClips(duration: number): ShortClip[] {
  const maxDur = Math.max(25, Math.min(duration, 45));
  const c1End = Math.min(duration, maxDur);
  const c2Start = Math.min(Math.max(0, duration - 40), Math.floor(duration * 0.35));
  const c2End = Math.min(duration, c2Start + 35);

  return [
    {
      id: crypto.randomUUID(),
      title: '전도는 왜 존중에서 시작될까',
      verse: '사무엘상 2장 30절',
      summary: '상대방을 진심으로 존중하는 태도가 복음 전도의 첫걸음임을 강조하는 핵심 구간',
      startTime: 0,
      endTime: Math.max(10, Math.floor(c1End)),
      style: {
        fontStyle: 'noto-serif',
        highlightColor: '#FACC15',
        template: 'cinema',
        showTitle: true,
        showVerse: true,
        showCaptions: true,
      },
      subtitles: [
        { id: crypto.randomUUID(), start: 0, end: 4, text: '존중이 전도의 시작입니다' },
        { id: crypto.randomUUID(), start: 4, end: 8, text: '나를 존중히 여기는 자를 내가 존중히 여기고' },
        { id: crypto.randomUUID(), start: 8, end: 13, text: '이웃을 향한 따뜻한 시선이 마음을 엽니다' },
        { id: crypto.randomUUID(), start: 13, end: 18, text: '말씀 앞에서 먼저 겸손히 서는 삶' },
        { id: crypto.randomUUID(), start: 18, end: 24, text: '오늘 하루 만나는 모든 이를 존중해 보세요' },
      ],
    },
    {
      id: crypto.randomUUID(),
      title: '흔들리는 일상 속 붙잡아야 할 약속',
      verse: '이사야 41장 10절',
      summary: '두려움과 염려 가운데서도 함께하시는 하나님의 약속을 전하는 위로의 메시지',
      startTime: Math.floor(c2Start),
      endTime: Math.max(Math.floor(c2Start) + 10, Math.floor(c2End)),
      style: {
        fontStyle: 'noto-sans',
        highlightColor: '#60A5FA',
        template: 'basic',
        showTitle: true,
        showVerse: true,
        showCaptions: true,
      },
      subtitles: [
        { id: crypto.randomUUID(), start: 0, end: 5, text: '두려워하지 말라 내가 너와 함께 함이라' },
        { id: crypto.randomUUID(), start: 5, end: 10, text: '우리의 상황은 흔들려도 약속은 흔들리지 않습니다' },
        { id: crypto.randomUUID(), start: 10, end: 16, text: '오늘도 주님의 오른손이 여러분을 붙드십니다' },
      ],
    },
  ];
}

export async function analyzeSermonWithGemini(
  apiKey: string,
  audioPath: string,
  duration: number,
  direction?: string,
  subtitleMode: 'full' | 'key' = 'full'
): Promise<ShortClip[]> {
  const ai = new GoogleGenAI({ apiKey });

  // Upload compact audio to Gemini File API
  const uploaded = await ai.files.upload({
    file: audioPath,
    config: { mimeType: 'audio/mpeg' },
  });

  try {
    const prompt = `당신은 교회 설교 영상을 유튜브 쇼츠/인스타 릴스(9:16 세로 영상)로 편집하는 전문 PD입니다.
첨부된 설교 오디오(총 길이 약 ${Math.round(duration)}초)를 듣고, 성도들에게 가장 은혜롭고 임팩트 있는 쇼츠 하이라이트 구간 3개를 선정해 주세요.
${direction ? `\n사용자 추가 요청 방향: ${direction}\n` : ''}
규칙:
1. 각 클립은 반드시 **35초~55초 길이**(endTime - startTime >= 35)로 선정하고, startTime과 endTime은 0 이상 ${Math.floor(duration)} 이하의 초(number)로 지정하세요.
2. title은 호기심을 끌고 은혜로운 10~20자 한국어 제목으로 작성하세요.
3. verse는 설교에서 언급되거나 내용과 가장 잘 어울리는 성경 구절(예: "사무엘상 2장 30절")을 적으세요.
4. ${
      subtitleMode === 'key'
        ? 'subtitles는 전체 말을 받아적지 말고, 해당 클립에서 설교자가 강조하는 **핵심 포인트(은혜로운 핵심 메시지) 3~5개만** 뽑아 10~20자 내외의 임팩트 있는 핵심 문구로 정리하고, 설교자가 정확히 그 핵심 포인트를 말하는 음성 시간대(start ~ end)에 딱 맞춰 작성하세요.'
        : 'subtitles는 해당 클립 구간(startTime ~ endTime)의 실제 설교 음성을 한국어 자막으로 정확히 받아적어 3~6초 단위로 나누세요.'
    }
   - 중요: subtitle의 start, end는 원본 영상 기준이 아니라 **해당 클립 시작을 0초로 하는 상대 시간(초)**으로 작성하세요.`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: [
        {
          role: 'user',
          parts: [
            { fileData: { fileUri: uploaded.uri!, mimeType: uploaded.mimeType! } },
            { text: prompt },
          ],
        },
      ],
      config: {
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            clips: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  title: { type: Type.STRING },
                  verse: { type: Type.STRING },
                  summary: { type: Type.STRING },
                  startTime: { type: Type.NUMBER },
                  endTime: { type: Type.NUMBER },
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
                required: ['title', 'verse', 'summary', 'startTime', 'endTime', 'subtitles'],
              },
            },
          },
          required: ['clips'],
        },
      },
    });

    const parsed = JSON.parse(response.text || '{"clips":[]}');
    const templates = ['cinema', 'basic', 'coral', 'white'] as const;
    const colors = ['#FACC15', '#60A5FA', '#FB923C', '#4ADE80'];

    return (parsed.clips || []).map((c: any, idx: number): ShortClip => {
      const minClipDur = Math.min(duration, 30);
      const startTime = Math.max(0, Math.min(Math.max(0, duration - minClipDur), Number(c.startTime) || 0));
      const rawEnd = Number(c.endTime) || startTime + 45;
      const endTime = Math.min(duration, Math.max(startTime + minClipDur, rawEnd));
      return {
        id: crypto.randomUUID(),
        title: c.title || `설교 하이라이트 ${idx + 1}`,
        verse: c.verse || '',
        summary: c.summary || '',
        startTime,
        endTime,
        style: {
          fontStyle: idx % 2 === 0 ? 'noto-serif' : 'noto-sans',
          highlightColor: colors[idx % colors.length],
          template: templates[idx % templates.length],
          showTitle: true,
          showVerse: true,
          showCaptions: true,
        },
        subtitles: (c.subtitles || []).map((s: any) => ({
          id: crypto.randomUUID(),
          start: Math.max(0, Number(s.start) || 0),
          end: Math.max(0.5, Number(s.end) || 3),
          text: String(s.text || ''),
        })),
      };
    });
  } finally {
    if (uploaded.name) {
      await ai.files.delete({ name: uploaded.name }).catch(() => {});
    }
  }
}

export async function transcribeSegmentWithGemini(
  apiKey: string,
  audioPath: string,
  offsetSec: number,
  segmentDuration: number
): Promise<ShortClip['subtitles']> {
  const ai = new GoogleGenAI({ apiKey });
  const uploaded = await ai.files.upload({
    file: audioPath,
    config: { mimeType: 'audio/mpeg' },
  });

  try {
    const prompt = `당신은 한국 교회 설교 전문 속기사입니다.
첨부된 설교 오디오 구간(총 길이 약 ${Math.round(segmentDuration)}초)을 주의 깊게 듣고, 실제 말하는 내용을 정확한 한국어 자막으로 받아적어 주세요.

규칙:
1. 성경 인명·지명·권명·신앙 용어(예: 하나님, 예수님, 성령, 복음, 은혜, 예루살렘, 빌립보서, 결박 등)를 설교 문맥에 맞게 정확히 표기하세요.
2. 들리지 않는 내용을 임의로 지어내지 말고, 실제 발화된 내용만 자연스러운 한국어 맞춤법과 띄어쓰기로 적으세요.
3. 각 자막은 쇼츠 화면에서 읽기 좋게 12~22자 내외(3~5초 단위)로 자연스럽게 나누세요.
4. start와 end는 이 오디오 시작을 0초로 하는 초(number)로 실제 발화 시점에 정확히 맞춰 주세요.`;

    const response = await ai.models.generateContent({
      model: 'gemini-3.5-flash-lite',
      contents: [
        {
          role: 'user',
          parts: [
            { fileData: { fileUri: uploaded.uri!, mimeType: uploaded.mimeType! } },
            { text: prompt },
          ],
        },
      ],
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
    return (parsed.subtitles || []).map((s: any) => ({
      id: crypto.randomUUID(),
      start: Number((offsetSec + Math.max(0, Number(s.start) || 0)).toFixed(1)),
      end: Number((offsetSec + Math.min(segmentDuration, Math.max(0.5, Number(s.end) || 3))).toFixed(1)),
      text: String(s.text || '').trim(),
    })).filter((s: any) => s.text.length > 0);
  } finally {
    if (uploaded.name) {
      await ai.files.delete({ name: uploaded.name }).catch(() => {});
    }
  }
}
