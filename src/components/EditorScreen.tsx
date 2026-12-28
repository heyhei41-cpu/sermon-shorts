import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Save,
  Download,
  Type as TypeIcon,
  Image as ImageIcon,
  Scissors,
  Plus,
  Trash2,
  Loader2,
  Check,
  Sparkles,
} from 'lucide-react';
import type { BrandTemplateId, FontStyleId, SermonProject, ShortClip } from '../../shared/types';
import { ShortPreview } from './ShortPreview';

interface EditorScreenProps {
  project: SermonProject;
  initialClip: ShortClip;
  onBack: () => void;
  onProjectUpdated: (project: SermonProject) => void;
}

const HIGHLIGHT_COLORS = ['#FFFFFF', '#FACC15', '#60A5FA', '#FB923C', '#4ADE80'];

const TEMPLATES: { id: BrandTemplateId; name: string; previewClass: string }[] = [
  { id: 'basic', name: '기본', previewClass: 'bg-slate-900 border-slate-700 text-white' },
  { id: 'white', name: '화이트', previewClass: 'bg-white border-slate-300 text-slate-900' },
  { id: 'cinema', name: '시네마', previewClass: 'bg-black border-indigo-500 text-white' },
  { id: 'coral', name: '코랄', previewClass: 'bg-orange-900 border-orange-500 text-amber-100' },
];

export const EditorScreen: React.FC<EditorScreenProps> = ({
  project,
  initialClip,
  onBack,
  onProjectUpdated,
}) => {
  const [clip, setClip] = useState<ShortClip>(initialClip);
  const [leftTab, setLeftTab] = useState<'style' | 'subtitles' | 'source'>('style');
  const [currentTime, setCurrentTime] = useState(0);
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportedUrl, setExportedUrl] = useState<string | null>(initialClip.exportedUrl || null);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [summarizing, setSummarizing] = useState(false);

  const imgInputRef = useRef<HTMLInputElement>(null);
  const isFirstRenderRef = useRef(true);
  const clipDuration = Math.max(1, clip.endTime - clip.startTime);

  // Auto-save edits 1s after any change so nothing is ever lost
  useEffect(() => {
    if (isFirstRenderRef.current) {
      isFirstRenderRef.current = false;
      return;
    }
    const timer = setTimeout(() => {
      saveClip(clip);
    }, 1000);
    return () => clearTimeout(timer);
  }, [clip]);

  const saveClip = async (targetClip = clip) => {
    setSaving(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/clips/${targetClip.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(targetClip),
      });
      if (res.ok) {
        const updated = await res.json();
        const updatedClips = project.clips.map((c) => (c.id === updated.id ? updated : c));
        onProjectUpdated({ ...project, clips: updatedClips });
        setSavedToast(true);
        setTimeout(() => setSavedToast(false), 1800);
      }
    } finally {
      setSaving(false);
    }
  };

  const handleExport = async () => {
    await saveClip();
    setExporting(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/clips/${clip.id}/export`, {
        method: 'POST',
      });
      const data = await res.json();
      if (res.ok && data.exportedUrl) {
        setExportedUrl(data.exportedUrl);
        window.location.href = data.exportedUrl;
      } else {
        alert(data.error || '내보내기 실패');
      }
    } finally {
      setExporting(false);
    }
  };

  const handleUploadImage = async (file: File) => {
    setUploadingImg(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await fetch(`/api/projects/${project.id}/image`, {
        method: 'POST',
        body: fd,
      });
      const updatedProject = await res.json();
      if (res.ok) {
        onProjectUpdated(updatedProject);
      }
    } finally {
      setUploadingImg(false);
    }
  };

  const updateStyle = (patch: Partial<ShortClip['style']>) => {
    setClip((prev) => ({ ...prev, style: { ...prev.style, ...patch } }));
  };

  const updateSubtitle = (id: string, patch: Partial<ShortClip['subtitles'][number]>) => {
    setClip((prev) => ({
      ...prev,
      subtitles: prev.subtitles.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    }));
  };

  const transcribeFullClip = async () => {
    setTranscribing(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/clips/${clip.id}/transcribe-more`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startTime: clip.startTime,
          fromRelSec: 0,
          toRelSec: clipDuration,
        }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.subtitles) && data.subtitles.length > 0) {
        setClip((prev) => ({
          ...prev,
          style: { ...prev.style, showCaptions: true },
          subtitles: data.subtitles,
        }));
      } else {
        alert(data.error || '전체 자막 생성 실패');
      }
    } finally {
      setTranscribing(false);
    }
  };

  const convertToKeyCaptions = async () => {
    if (clip.subtitles.length === 0) return;
    setSummarizing(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/clips/${clip.id}/summarize-captions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ subtitles: clip.subtitles }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.subtitles) && data.subtitles.length > 0) {
        setClip((prev) => ({
          ...prev,
          style: { ...prev.style, showCaptions: true },
          subtitles: data.subtitles,
        }));
      } else {
        alert(data.error || '핵심 자막 변환 실패');
      }
    } finally {
      setSummarizing(false);
    }
  };

  const addSubtitle = () => {
    const lastEnd = clip.subtitles.length > 0 ? clip.subtitles[clip.subtitles.length - 1].end : 0;
    const start = Math.min(Math.max(0, clipDuration - 2), lastEnd);
    const end = Math.min(clipDuration, start + 4);
    const newId = `sub-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setClip((prev) => ({
      ...prev,
      subtitles: [
        ...prev.subtitles,
        { id: newId, start, end, text: '새 자막을 입력하세요' },
      ],
    }));
  };

  const autoAddSubtitlesFromAudio = async () => {
    const lastEnd = clip.subtitles.length > 0 ? clip.subtitles[clip.subtitles.length - 1].end : 0;
    let targetEndTime = clip.endTime;
    let targetDur = clipDuration;

    // If already at the end of clip, automatically extend by +10s
    if (lastEnd >= targetDur - 1) {
      targetEndTime = Math.min(project.duration, clip.endTime + 10);
      targetDur = Math.max(1, targetEndTime - clip.startTime);
      if (targetDur <= lastEnd + 0.5) {
        alert('설교 원본의 끝까지 자막이 모두 생성되었습니다.');
        return;
      }
      setClip((prev) => ({ ...prev, endTime: targetEndTime }));
    }

    setTranscribing(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/clips/${clip.id}/transcribe-more`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          startTime: clip.startTime,
          fromRelSec: lastEnd,
          toRelSec: targetDur,
        }),
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.subtitles) && data.subtitles.length > 0) {
        setClip((prev) => ({
          ...prev,
          endTime: targetEndTime,
          subtitles: [...prev.subtitles, ...data.subtitles],
        }));
      } else {
        alert(data.error || '해당 구간에서 음성을 인식하지 못했습니다.');
      }
    } finally {
      setTranscribing(false);
    }
  };

  const deleteSubtitle = (id: string) => {
    setClip((prev) => ({
      ...prev,
      subtitles: prev.subtitles.filter((s) => s.id !== id),
    }));
  };

  const cutSubtitleAndMedia = (sub: ShortClip['subtitles'][number]) => {
    const cutLen = Math.max(0.1, sub.end - sub.start);
    setClip((prev) => {
      const nextDeleted = [...(prev.deletedRanges || []), { start: sub.start, end: sub.end }].sort(
        (a, b) => a.start - b.start
      );
      const nextSubs = prev.subtitles
        .filter((s) => s.id !== sub.id)
        .map((s) =>
          s.start >= sub.end
            ? {
                ...s,
                start: Number(Math.max(0, s.start - cutLen).toFixed(1)),
                end: Number(Math.max(0.5, s.end - cutLen).toFixed(1)),
              }
            : s
        );
      return {
        ...prev,
        deletedRanges: nextDeleted,
        subtitles: nextSubs,
      };
    });
  };

  return (
    <div className="flex flex-col h-[calc(100dvh-56px)] overflow-hidden lg:h-auto lg:min-h-[calc(100vh-56px)] lg:overflow-visible bg-slate-100">
      {/* Editor Top Bar */}
      <div className="shrink-0 bg-white border-b border-slate-200 px-3 sm:px-4 py-2 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <button
            onClick={onBack}
            className="p-1.5 rounded-xl hover:bg-slate-100 text-slate-600 cursor-pointer shrink-0"
            title="돌아가기"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <input
            type="text"
            value={clip.title}
            onChange={(e) => setClip({ ...clip, title: e.target.value })}
            className="font-bold text-slate-900 text-sm bg-transparent border-b border-transparent focus:border-indigo-500 focus:outline-none px-1 min-w-0 flex-1 truncate"
          />
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {exportedUrl && (
            <a
              href={exportedUrl}
              download
              className="px-2.5 py-1.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-bold hover:bg-emerald-100 whitespace-nowrap"
            >
              MP4
            </a>
          )}
          <button
            onClick={() => saveClip()}
            disabled={saving}
            className="px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
          >
            {savedToast ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Save className="w-3.5 h-3.5" />}
            {savedToast ? '저장됨' : '저장'}
          </button>
          <button
            onClick={handleExport}
            disabled={exporting}
            className="px-3 sm:px-4 py-1.5 sm:py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-400 text-white text-xs font-bold flex items-center gap-1 shadow cursor-pointer whitespace-nowrap"
          >
            {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            {exporting ? '렌더링...' : '내보내기'}
          </button>
        </div>
      </div>

      {/* Main Workspace: Mobile = sticky video top + scrolling panel bottom; Desktop = 3-col */}
      <div className="flex-1 min-h-0 flex flex-col lg:grid lg:grid-cols-[72px_1fr_360px] gap-0">
        {/* Left Tool Rail (Desktop only, mobile uses quick tab switcher) */}
        <div className="hidden lg:flex bg-white border-r border-slate-200 flex-col items-center justify-start py-4 gap-2">
          {[
            { id: 'style', label: '제목·스타일', icon: TypeIcon },
            { id: 'subtitles', label: '자막 편집', icon: Sparkles },
            { id: 'source', label: '배경·컷', icon: Scissors },
          ].map((item) => {
            const Icon = item.icon;
            const active = leftTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setLeftTab(item.id as any)}
                className={`flex flex-col items-center justify-center px-3 lg:w-16 py-2 rounded-xl text-[11px] font-bold transition cursor-pointer ${
                  active ? 'bg-indigo-50 text-indigo-600' : 'text-slate-500 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-5 h-5 mb-1" />
                {item.label}
              </button>
            );
          })}
        </div>

        {/* Center Preview Canvas (Pinned on mobile) */}
        <div className="shrink-0 flex flex-col items-center justify-center py-2.5 px-4 lg:p-6 bg-slate-100/90 gap-2 border-b border-slate-200 lg:border-b-0">
          <ShortPreview
            project={project}
            clip={clip}
            currentTime={currentTime}
            onTimeUpdate={setCurrentTime}
            onTitleTopChange={(top) => updateStyle({ titleTop: top })}
            onCaptionBottomChange={(bottom) => updateStyle({ captionBottom: bottom })}
            compact
          />
          <div className="flex items-center gap-2 bg-white px-3 py-1.5 rounded-full border border-slate-200 shadow-sm text-xs">
            <span className="font-semibold text-slate-500">길이({Math.round(clipDuration)}초)</span>
            {[-5, 5, 10].map((delta) => (
              <button
                key={delta}
                onClick={() =>
                  setClip((prev) => ({
                    ...prev,
                    endTime: Math.min(
                      project.duration,
                      Math.max(prev.startTime + 5, prev.endTime + delta)
                    ),
                  }))
                }
                className="px-2.5 py-1 rounded-full bg-slate-100 hover:bg-indigo-100 text-slate-700 font-bold cursor-pointer"
              >
                {delta > 0 ? `+${delta}초` : `${delta}초`}
              </button>
            ))}
          </div>
        </div>

        {/* Right Inspector Panel (Pinned tabs + independent scroll on mobile) */}
        <div className="flex-1 min-h-0 flex flex-col bg-white lg:border-l border-slate-200 lg:max-h-[calc(100vh-220px)]">
          {/* Sticky Mobile Tab Switcher right under preview */}
          <div className="shrink-0 grid grid-cols-3 gap-1.5 p-2 bg-slate-100 border-b border-slate-200 lg:hidden">
            {[
              { id: 'style', label: '제목·스타일' },
              { id: 'subtitles', label: `자막 수정 (${clip.subtitles.length})` },
              { id: 'source', label: '배경·컷' },
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setLeftTab(t.id as any)}
                className={`py-2 rounded-lg text-xs font-bold transition cursor-pointer ${
                  leftTab === t.id ? 'bg-white text-indigo-600 shadow-sm' : 'text-slate-600'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5">

          {leftTab === 'style' && (
            <div className="space-y-4">
              {/* Aspect Ratio Switcher: 9:16 Shorts vs 16:9 Long-form */}
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl">
                {[
                  { id: '9:16' as const, label: '📱 9:16 세로 (쇼츠)' },
                  { id: '16:9' as const, label: '🖥️ 16:9 가로 (롱폼)' },
                ].map((r) => (
                  <button
                    key={r.id}
                    onClick={() => updateStyle({ aspectRatio: r.id })}
                    className={`py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                      (clip.style.aspectRatio || '9:16') === r.id
                        ? 'bg-white text-indigo-600 shadow-sm'
                        : 'text-slate-500'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>

              {/* Visibility Toggles: Title / Verse / Captions / Keep Caption / Warm Audio */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                {[
                  { label: '제목 표시', key: 'showTitle' as const, active: clip.style.showTitle },
                  { label: '성경구절', key: 'showVerse' as const, active: clip.style.showVerse },
                  { label: '자막 표시', key: 'showCaptions' as const, active: clip.style.showCaptions },
                  { label: '📌 자막 유지', key: 'keepCaption' as const, active: Boolean(clip.style.keepCaption) },
                  { label: '🎙️ 음질 부드럽게', key: 'warmAudio' as const, active: clip.style.warmAudio ?? true },
                ].map((t) => (
                  <button
                    key={t.key}
                    onClick={() => updateStyle({ [t.key]: !t.active })}
                    className={`py-1.5 px-2 rounded-xl text-xs font-bold border transition cursor-pointer ${
                      t.active
                        ? 'bg-indigo-50 border-indigo-300 text-indigo-700'
                        : 'bg-slate-50 border-slate-200 text-slate-400 line-through'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              {/* Title & Verse FIRST for instant access */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-slate-500">제목 & 성경 구절</label>
                <input
                  type="text"
                  value={clip.title}
                  onChange={(e) => setClip({ ...clip, title: e.target.value })}
                  placeholder="제목"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-semibold"
                />
                <input
                  type="text"
                  value={clip.verse}
                  onChange={(e) => setClip({ ...clip, verse: e.target.value })}
                  placeholder="성경 구절"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div>
                {/* Font Style */}
                <label className="block text-xs font-semibold text-slate-500 mb-1.5">폰트 스타일</label>
                <select
                  value={clip.style.fontStyle}
                  onChange={(e) => updateStyle({ fontStyle: e.target.value as FontStyleId })}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm font-medium bg-white"
                >
                  <option value="noto-serif">명조 Bold (Noto Serif)</option>
                  <option value="noto-sans">고딕 Bold (Noto Sans)</option>
                  <option value="gowun-batang">고운바탕 (감성 명조)</option>
                </select>
              </div>

              {/* Title Color */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-2">제목 색상</label>
                <div className="flex items-center gap-2.5">
                  {HIGHLIGHT_COLORS.map((hex) => (
                    <button
                      key={hex}
                      onClick={() => updateStyle({ highlightColor: hex })}
                      className={`w-9 h-9 rounded-xl border-2 transition cursor-pointer ${
                        clip.style.highlightColor === hex
                          ? 'border-indigo-600 scale-110 shadow'
                          : 'border-slate-200'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              {/* Caption Color */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-2">자막 색상</label>
                <div className="flex items-center gap-2.5">
                  {['#FFFFFF', '#FACC15', '#60A5FA', '#FB923C', '#4ADE80', '#F472B6'].map((hex) => (
                    <button
                      key={hex}
                      onClick={() => updateStyle({ captionColor: hex })}
                      className={`w-8 h-8 rounded-xl border-2 transition cursor-pointer ${
                        (clip.style.captionColor || '#FFFFFF') === hex
                          ? 'border-indigo-600 scale-110 shadow'
                          : 'border-slate-200'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
              </div>

              {/* Title Size, Caption Size, Letter Spacing, Position with fine -/+ buttons */}
              <div className="space-y-3 pt-2 border-t border-slate-100">
                {[
                  {
                    label: '제목 크기',
                    key: 'titleFontSize' as const,
                    val: clip.style.titleFontSize ?? 18,
                    min: 10,
                    max: 32,
                    step: 0.5,
                    unit: 'px',
                  },
                  {
                    label: '자막 크기',
                    key: 'captionFontSize' as const,
                    val: clip.style.captionFontSize ?? 15,
                    min: 10,
                    max: 28,
                    step: 0.5,
                    unit: 'px',
                  },
                  {
                    label: '자간 크기',
                    key: 'letterSpacing' as const,
                    val: clip.style.letterSpacing ?? 0,
                    min: -2,
                    max: 8,
                    step: 0.2,
                    unit: 'px',
                  },
                  {
                    label: '제목 위치 (위에서)',
                    key: 'titleTop' as const,
                    val: clip.style.titleTop ?? 8,
                    min: 2,
                    max: 65,
                    step: 0.5,
                    unit: '%',
                  },
                  {
                    label: '자막 위치 (아래에서)',
                    key: 'captionBottom' as const,
                    val: clip.style.captionBottom ?? 18,
                    min: 8,
                    max: 70,
                    step: 0.5,
                    unit: '%',
                  },
                ].map((ctrl) => (
                  <div key={ctrl.key}>
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-500 mb-1">
                      <span>{ctrl.label}</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          onClick={() =>
                            updateStyle({
                              [ctrl.key]: Math.max(ctrl.min, Number((ctrl.val - ctrl.step).toFixed(1))),
                            })
                          }
                          className="w-6 h-6 rounded-md bg-slate-100 hover:bg-indigo-100 text-slate-700 font-bold flex items-center justify-center cursor-pointer"
                        >
                          -
                        </button>
                        <span className="w-12 text-center tabular-nums text-slate-700">
                          {ctrl.val}
                          {ctrl.unit}
                        </span>
                        <button
                          onClick={() =>
                            updateStyle({
                              [ctrl.key]: Math.min(ctrl.max, Number((ctrl.val + ctrl.step).toFixed(1))),
                            })
                          }
                          className="w-6 h-6 rounded-md bg-slate-100 hover:bg-indigo-100 text-slate-700 font-bold flex items-center justify-center cursor-pointer"
                        >
                          +
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={ctrl.min}
                      max={ctrl.max}
                      step={ctrl.step}
                      value={ctrl.val}
                      onChange={(e) => updateStyle({ [ctrl.key]: Number(e.target.value) })}
                      className="hidden sm:block w-full accent-indigo-600 cursor-pointer"
                    />
                  </div>
                ))}
              </div>

              {/* Brand Templates */}
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-2">브랜드 템플릿</label>
                <div className="grid grid-cols-4 gap-2">
                  {TEMPLATES.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => updateStyle({ template: t.id })}
                      className={`p-2 rounded-xl border-2 text-center transition cursor-pointer ${
                        clip.style.template === t.id
                          ? 'border-indigo-600 ring-2 ring-indigo-100'
                          : 'border-slate-200 hover:border-slate-300'
                      }`}
                    >
                      <div className={`h-12 rounded-lg mb-1.5 border ${t.previewClass} flex items-center justify-center text-[10px] font-bold`}>
                        Aa
                      </div>
                      <span className="text-[11px] font-semibold text-slate-700">{t.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {leftTab === 'subtitles' && (
            <div>
              {/* Subtitles Editor */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-1.5 mb-2">
                  <label className="text-xs font-semibold text-slate-500">자막 목록 ({clip.subtitles.length})</label>
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={convertToKeyCaptions}
                      disabled={summarizing || transcribing || clip.subtitles.length === 0}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-700 text-[11px] font-bold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      {summarizing ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                      {summarizing ? '변환 중...' : '핵심만'}
                    </button>
                    <button
                      onClick={transcribeFullClip}
                      disabled={transcribing || summarizing}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 text-[11px] font-bold disabled:opacity-50 cursor-pointer whitespace-nowrap"
                    >
                      {transcribing ? <Loader2 className="w-3 h-3 animate-spin" /> : <TypeIcon className="w-3 h-3" />}
                      {transcribing ? '생성 중...' : '전체 자막'}
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1 mb-2.5">
                  <span className="text-[11px] font-semibold text-slate-500 mr-auto">전체 싱크:</span>
                  {[-1, -0.5, -0.2, 0.2, 0.5, 1].map((delta) => (
                    <button
                      key={delta}
                      onClick={() =>
                        setClip((prev) => ({
                          ...prev,
                          subtitles: prev.subtitles.map((s) => ({
                            ...s,
                            start: Math.max(0, Number((s.start + delta).toFixed(1))),
                            end: Math.max(0.5, Number((s.end + delta).toFixed(1))),
                          })),
                        }))
                      }
                      className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-indigo-100 text-slate-700 text-[11px] font-bold cursor-pointer"
                    >
                      {delta > 0 ? `+${delta}s` : `${delta}s`}
                    </button>
                  ))}
                </div>
                {(clip.deletedRanges?.length || 0) > 0 && (
                  <div className="mb-2.5 px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 flex items-center justify-between text-[11px] text-rose-700">
                    <span>✂️ 음성·영상 {clip.deletedRanges!.length}개 구간 삭제됨</span>
                    <button
                      onClick={() => setClip((prev) => ({ ...prev, deletedRanges: [] }))}
                      className="font-bold underline cursor-pointer"
                    >
                      구간 복구
                    </button>
                  </div>
                )}
                <div className="space-y-2">
                  {clip.subtitles.map((sub) => (
                    <div key={sub.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <div className="flex flex-wrap items-center gap-1">
                          <button
                            onClick={() =>
                              updateSubtitle(sub.id, { start: Math.max(0, Number((sub.start - 0.2).toFixed(1))) })
                            }
                            className="w-5 h-5 rounded bg-slate-200 hover:bg-indigo-100 text-slate-700 font-bold flex items-center justify-center cursor-pointer"
                            title="시작 -0.2초"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            step="0.1"
                            value={sub.start}
                            onChange={(e) => updateSubtitle(sub.id, { start: Number(e.target.value) })}
                            className="w-12 px-1 py-0.5 rounded border border-slate-300 bg-white text-slate-800 text-center"
                          />
                          <button
                            onClick={() =>
                              updateSubtitle(sub.id, { start: Number((sub.start + 0.2).toFixed(1)) })
                            }
                            className="w-5 h-5 rounded bg-slate-200 hover:bg-indigo-100 text-slate-700 font-bold flex items-center justify-center cursor-pointer"
                            title="시작 +0.2초"
                          >
                            +
                          </button>
                          <span className="mx-0.5">~</span>
                          <button
                            onClick={() =>
                              updateSubtitle(sub.id, { end: Math.max(sub.start + 0.2, Number((sub.end - 0.2).toFixed(1))) })
                            }
                            className="w-5 h-5 rounded bg-slate-200 hover:bg-indigo-100 text-slate-700 font-bold flex items-center justify-center cursor-pointer"
                            title="종료 -0.2초"
                          >
                            -
                          </button>
                          <input
                            type="number"
                            step="0.1"
                            value={sub.end}
                            onChange={(e) => updateSubtitle(sub.id, { end: Number(e.target.value) })}
                            className="w-12 px-1 py-0.5 rounded border border-slate-300 bg-white text-slate-800 text-center"
                          />
                          <button
                            onClick={() =>
                              updateSubtitle(sub.id, { end: Math.min(clipDuration, Number((sub.end + 0.2).toFixed(1))) })
                            }
                            className="w-5 h-5 rounded bg-slate-200 hover:bg-indigo-100 text-slate-700 font-bold flex items-center justify-center cursor-pointer"
                            title="종료 +0.2초"
                          >
                            +
                          </button>
                          <button
                            onClick={() => {
                              const dur = Math.max(1, sub.end - sub.start);
                              const nextStart = Number(currentTime.toFixed(1));
                              updateSubtitle(sub.id, {
                                start: nextStart,
                                end: Number(Math.min(clipDuration, nextStart + dur).toFixed(1)),
                              });
                            }}
                            className="ml-1 px-1.5 py-0.5 rounded bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold text-[10px] cursor-pointer"
                            title="현재 재생 중인 음성 위치로 이 자막 시작 시간 맞추기"
                          >
                            현재시각
                          </button>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => cutSubtitleAndMedia(sub)}
                            className="px-1.5 py-0.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold text-[10px] inline-flex items-center gap-0.5 cursor-pointer"
                            title="이 자막과 해당 구간의 음성/영상을 함께 삭제"
                          >
                            <Scissors className="w-3 h-3" /> 구간삭제
                          </button>
                          <button
                            onClick={() => deleteSubtitle(sub.id)}
                            className="text-slate-400 hover:text-red-500 cursor-pointer"
                            title="자막 글자만 삭제"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                      <input
                        type="text"
                        value={sub.text}
                        onChange={(e) => updateSubtitle(sub.id, { text: e.target.value })}
                        className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white text-xs font-medium text-slate-800"
                      />
                    </div>
                  ))}
                </div>
                <div className="mt-3 grid grid-cols-1 gap-2">
                  <button
                    onClick={autoAddSubtitlesFromAudio}
                    disabled={transcribing}
                    className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-400 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow cursor-pointer"
                  >
                    {transcribing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                    {transcribing ? '음성 듣고 자막 생성 중...' : 'AI 음성으로 뒷부분 자막 자동 추가'}
                  </button>
                  <button
                    onClick={addSubtitle}
                    className="w-full py-2 rounded-xl border border-dashed border-slate-300 hover:border-indigo-400 text-slate-600 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" /> 빈 자막 직접 추가
                  </button>
                </div>
              </div>
            </div>
          )}

          {leftTab === 'source' && (
            <div className="space-y-6">
              <div className="space-y-3">
                <h3 className="font-bold text-slate-900 text-sm">배경 이미지 소스</h3>
                <p className="text-xs text-slate-500">
                  MP3 오디오 설교의 배경 이미지를 올리거나 교체할 수 있습니다.
                </p>
                <input
                  ref={imgInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleUploadImage(f);
                  }}
                />
                {project.imageUrl && (
                  <img
                    src={project.imageUrl}
                    alt="현재 배경"
                    className="w-full h-40 object-cover rounded-2xl border border-slate-200"
                  />
                )}
                <button
                  onClick={() => imgInputRef.current?.click()}
                  disabled={uploadingImg}
                  className="w-full py-3 rounded-xl border-2 border-dashed border-indigo-300 hover:border-indigo-500 bg-indigo-50/40 text-indigo-700 font-bold text-sm cursor-pointer"
                >
                  {uploadingImg ? '업로드 중...' : '새 배경 이미지 올리기 (JPG/PNG)'}
                </button>
              </div>

              <div className="space-y-3 pt-4 border-t border-slate-100">
                <h3 className="font-bold text-slate-900 text-sm">구간 컷 편집</h3>
                <p className="text-xs text-slate-500">
                  원본 설교(총 {Math.floor(project.duration)}초)에서 쇼츠로 사용할 시작·종료 시점을 조절합니다.
                </p>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs font-semibold text-slate-600">시작 시간 (초)</label>
                    <input
                      type="number"
                      min={0}
                      max={Math.floor(project.duration)}
                      value={clip.startTime}
                      onChange={(e) => setClip({ ...clip, startTime: Math.max(0, Number(e.target.value)) })}
                      className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-semibold text-slate-600">종료 시간 (초)</label>
                    <input
                      type="number"
                      min={1}
                      max={Math.floor(project.duration)}
                      value={clip.endTime}
                      onChange={(e) =>
                        setClip({ ...clip, endTime: Math.min(project.duration, Math.max(clip.startTime + 5, Number(e.target.value))) })
                      }
                      className="w-full mt-1 px-3 py-2 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 text-xs text-slate-600">
                  쇼츠 길이: <b>{Math.round(clipDuration)}초</b>
                </div>
              </div>
            </div>
          )}
          </div>
        </div>
      </div>

      {/* Bottom Multi-Track Timeline (Desktop only to keep mobile spacious) */}
      <div className="hidden lg:block bg-white border-t border-slate-200 px-4 py-3">
        <div className="max-w-6xl mx-auto space-y-2">
          {/* Time Ruler */}
          <div className="flex items-center gap-3 text-[11px] text-slate-400">
            <span className="w-8 font-bold text-slate-500">시간</span>
            <input
              type="range"
              min={0}
              max={clipDuration}
              step={0.1}
              value={currentTime}
              onChange={(e) => setCurrentTime(Number(e.target.value))}
              className="flex-1 accent-indigo-600 cursor-pointer"
            />
            <span className="tabular-nums font-semibold text-slate-600">
              {currentTime.toFixed(1)}s / {clipDuration.toFixed(1)}s
            </span>
          </div>

          {/* V3: Title Track */}
          <div className="flex items-center gap-3">
            <span className="w-8 text-xs font-bold text-slate-500">V3</span>
            <div className="flex-1 h-7 rounded-lg bg-violet-100 border border-violet-200 px-3 flex items-center text-xs font-semibold text-violet-900 truncate">
              {clip.title}
            </div>
          </div>

          {/* V2: Captions Track */}
          <div className="flex items-center gap-3">
            <span className="w-8 text-xs font-bold text-slate-500">V2</span>
            <div className="relative flex-1 h-8 rounded-lg bg-slate-100 overflow-hidden">
              {clip.subtitles.map((sub) => {
                const leftPct = Math.max(0, (sub.start / clipDuration) * 100);
                const widthPct = Math.max(5, ((sub.end - sub.start) / clipDuration) * 100);
                return (
                  <button
                    key={sub.id}
                    onClick={() => setCurrentTime(sub.start)}
                    style={{ left: `${leftPct}%`, width: `${Math.min(100 - leftPct, widthPct)}%` }}
                    className="absolute top-0.5 bottom-0.5 px-2 rounded-md bg-indigo-600 hover:bg-indigo-500 text-white text-[11px] font-medium truncate text-left border border-indigo-400 cursor-pointer"
                    title={sub.text}
                  >
                    {sub.text}
                  </button>
                );
              })}
            </div>
          </div>

          {/* V1: Media Track */}
          <div className="flex items-center gap-3">
            <span className="w-8 text-xs font-bold text-slate-500">V1</span>
            <div className="flex-1 h-8 rounded-lg bg-slate-800 text-slate-200 px-3 flex items-center justify-between text-xs">
              <span className="truncate">{project.name}</span>
              <span className="text-[11px] text-slate-400 shrink-0 ml-2">
                {project.mediaType === 'audio' ? 'MP3 오디오 + 배경 이미지' : '원본 영상'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
