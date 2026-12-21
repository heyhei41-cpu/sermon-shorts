import React, { useState } from 'react';
import {
  Clapperboard,
  Tag,
  Pencil,
  Scissors,
  Download,
  ArrowLeft,
  Sparkles,
  Loader2,
  Check,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import type { SermonProject, ShortClip } from '../../shared/types';
import { ShortPreview } from './ShortPreview';

interface ClipsScreenProps {
  project: SermonProject;
  usedDemo?: boolean;
  onBack: () => void;
  onProjectUpdated: (project: SermonProject) => void;
  onOpenEditor: (clip: ShortClip) => void;
}

export const ClipsScreen: React.FC<ClipsScreenProps> = ({
  project,
  usedDemo,
  onBack,
  onProjectUpdated,
  onOpenEditor,
}) => {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [touchStartX, setTouchStartX] = useState<number | null>(null);
  const [mode, setMode] = useState<'menu' | 'more' | 'title' | 'cut'>('menu');
  const [direction, setDirection] = useState('');
  const [subtitleMode, setSubtitleMode] = useState<'key' | 'full'>('key');
  const [loadingMore, setLoadingMore] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportedUrl, setExportedUrl] = useState<string | null>(null);

  const clip = project.clips[selectedIdx] || project.clips[0];

  const [editTitle, setEditTitle] = useState(clip?.title || '');
  const [editVerse, setEditVerse] = useState(clip?.verse || '');
  const [editStart, setEditStart] = useState(clip?.startTime || 0);
  const [editEnd, setEditEnd] = useState(clip?.endTime || 30);

  const selectClip = (idx: number) => {
    setSelectedIdx(idx);
    const c = project.clips[idx];
    if (c) {
      setEditTitle(c.title);
      setEditVerse(c.verse);
      setEditStart(c.startTime);
      setEditEnd(c.endTime);
      setExportedUrl(c.exportedUrl || null);
    }
    setMode('menu');
  };

  const handleGenerateMore = async () => {
    setLoadingMore(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ direction, append: true, subtitleMode }),
      });
      const data = await res.json();
      if (res.ok && data.project) {
        onProjectUpdated(data.project);
        setSelectedIdx(data.project.clips.length - 1);
        setMode('menu');
        setDirection('');
      }
    } finally {
      setLoadingMore(false);
    }
  };

  const handleSaveQuickEdit = async (patch: Partial<ShortClip>) => {
    if (!clip) return;
    const res = await fetch(`/api/projects/${project.id}/clips/${clip.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(patch),
    });
    if (res.ok) {
      const updatedClip = await res.json();
      const updatedClips = project.clips.map((c) => (c.id === clip.id ? updatedClip : c));
      onProjectUpdated({ ...project, clips: updatedClips });
      setMode('menu');
    }
  };

  const handleExport = async () => {
    if (!clip) return;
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

  if (!clip) {
    return (
      <div className="max-w-xl mx-auto p-8 text-center">
        <p className="text-slate-600 mb-4">생성된 쇼츠 클립이 없습니다.</p>
        <button onClick={onBack} className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-semibold cursor-pointer">
          돌아가기
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto px-4 py-6 sm:py-10">
      <div className="flex items-center justify-between mb-6">
        <button
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> 새 설교 올리기
        </button>
        <div className="flex items-center gap-1.5">
          {project.clips.map((c, idx) => (
            <button
              key={c.id}
              onClick={() => selectClip(idx)}
              className={`px-3 py-1 rounded-full text-xs font-bold transition cursor-pointer ${
                idx === selectedIdx
                  ? 'bg-indigo-600 text-white shadow'
                  : 'bg-white border border-slate-200 text-slate-600 hover:border-indigo-300'
              }`}
            >
              {String(idx + 1).padStart(2, '0')}
            </button>
          ))}
        </div>
      </div>

      {usedDemo && (
        <div className="mb-6 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs sm:text-sm">
          현재 <b>Gemini API 키</b>가 설정되지 않아 <b>데모 자막/구간</b>으로 생성되었습니다. 우측 상단 <b>API 키 설정</b>에서 키를 입력하면 실제 설교 음성을 분석해 줍니다.
        </div>
      )}

      <div className="text-center mb-8">
        <h1 className="text-2xl sm:text-3xl font-black text-slate-900">
          AI가 뽑은 핵심 쇼츠 · <span className="text-orange-600">마음에 안 들면?</span>
        </h1>
        <p className="text-sm text-slate-500 mt-1">{clip.summary}</p>
      </div>

      <div className="flex flex-col md:flex-row items-center md:items-start justify-center gap-8">
        {/* Left: 9:16 Live Preview with Left/Right swipe & arrows */}
        <div
          className="flex flex-col items-center gap-3"
          onTouchStart={(e) => setTouchStartX(e.touches[0].clientX)}
          onTouchEnd={(e) => {
            if (touchStartX === null) return;
            const diff = e.changedTouches[0].clientX - touchStartX;
            setTouchStartX(null);
            if (Math.abs(diff) > 45 && project.clips.length > 1) {
              if (diff < 0) selectClip((selectedIdx + 1) % project.clips.length);
              else selectClip((selectedIdx - 1 + project.clips.length) % project.clips.length);
            }
          }}
        >
          <div className="flex items-center gap-2 sm:gap-3">
            {project.clips.length > 1 && (
              <button
                onClick={() => selectClip((selectedIdx - 1 + project.clips.length) % project.clips.length)}
                className="w-9 h-9 rounded-full bg-white border border-slate-200 shadow-sm hover:bg-indigo-50 text-slate-700 flex items-center justify-center cursor-pointer shrink-0"
                title="이전 쇼츠"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            <ShortPreview project={project} clip={clip} />
            {project.clips.length > 1 && (
              <button
                onClick={() => selectClip((selectedIdx + 1) % project.clips.length)}
                className="w-9 h-9 rounded-full bg-white border border-slate-200 shadow-sm hover:bg-indigo-50 text-slate-700 flex items-center justify-center cursor-pointer shrink-0"
                title="다음 쇼츠"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>
          {project.clips.length > 1 && (
            <div className="text-xs text-slate-400 font-medium">
              좌우로 밀거나 화살표로 쇼츠 선택 ({selectedIdx + 1} / {project.clips.length})
            </div>
          )}
        </div>

        {/* Right: Action Menu */}
        <div className="w-full max-w-sm space-y-3">
          <div className="text-xs font-bold text-slate-500 uppercase tracking-wider px-1">
            시작하기
          </div>

          {/* 1. 영상 더 생성하기 */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <button
              onClick={() => setMode(mode === 'more' ? 'menu' : 'more')}
              className="w-full flex items-center gap-3.5 p-4 text-left hover:bg-slate-50 transition cursor-pointer"
            >
              <div className="w-10 h-10 rounded-xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
                <Clapperboard className="w-5 h-5" />
              </div>
              <div>
                <div className="font-bold text-slate-900 text-sm">영상 더 생성하기</div>
                <div className="text-xs text-slate-500">원하는 방향으로 추가 쇼츠 추출</div>
              </div>
            </button>
            {mode === 'more' && (
              <div className="px-4 pb-4 pt-1 border-t border-slate-100 space-y-2.5">
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSubtitleMode('key')}
                    className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                      subtitleMode === 'key'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    핵심 포인트 자막
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubtitleMode('full')}
                    className={`flex-1 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                      subtitleMode === 'full'
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    전체 받아쓰기
                  </button>
                </div>
                <input
                  type="text"
                  value={direction}
                  onChange={(e) => setDirection(e.target.value)}
                  placeholder="예: 기도·위로에 대한 내용 위주로 뽑아줘 (선택)"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300 focus:border-indigo-500 focus:outline-none"
                />
                <button
                  onClick={handleGenerateMore}
                  disabled={loadingMore}
                  className="w-full py-2 rounded-xl bg-indigo-600 text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  {loadingMore ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {loadingMore ? 'AI 분석 중...' : '추가 생성'}
                </button>
              </div>
            )}
          </div>

          {/* 2. 제목 변경 */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <button
              onClick={() => {
                setEditTitle(clip.title);
                setEditVerse(clip.verse);
                setMode(mode === 'title' ? 'menu' : 'title');
              }}
              className="w-full flex items-center gap-3.5 p-4 text-left hover:bg-slate-50 transition cursor-pointer"
            >
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <Tag className="w-5 h-5" />
              </div>
              <div>
                <div className="font-bold text-slate-900 text-sm">제목 변경</div>
                <div className="text-xs text-slate-500">제목과 성경 구절을 바로 수정</div>
              </div>
            </button>
            {mode === 'title' && (
              <div className="px-4 pb-4 pt-1 border-t border-slate-100 space-y-2.5">
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  placeholder="쇼츠 제목"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                />
                <input
                  type="text"
                  value={editVerse}
                  onChange={(e) => setEditVerse(e.target.value)}
                  placeholder="성경 구절 (예: 사무엘상 2장 30절)"
                  className="w-full px-3 py-2 text-sm rounded-xl border border-slate-300"
                />
                <button
                  onClick={() => handleSaveQuickEdit({ title: editTitle, verse: editVerse })}
                  className="w-full py-2 rounded-xl bg-slate-900 text-white text-sm font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" /> 적용하기
                </button>
              </div>
            )}
          </div>

          {/* 3. 에디터로 편집하기 */}
          <button
            onClick={() => onOpenEditor(clip)}
            className="w-full flex items-center gap-3.5 p-4 text-left bg-white rounded-2xl border-2 border-orange-500 shadow-md hover:bg-orange-50/40 transition cursor-pointer"
          >
            <div className="w-10 h-10 rounded-xl bg-orange-100 text-orange-600 flex items-center justify-center shrink-0">
              <Pencil className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-slate-900 text-sm">에디터로 편집하기</div>
              <div className="text-xs text-slate-500">자막·글꼴·색·브랜드 템플릿·배경 이미지</div>
            </div>
          </button>

          {/* 4. 컷 편집 */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <button
              onClick={() => {
                setEditStart(clip.startTime);
                setEditEnd(clip.endTime);
                setMode(mode === 'cut' ? 'menu' : 'cut');
              }}
              className="w-full flex items-center gap-3.5 p-4 text-left hover:bg-slate-50 transition cursor-pointer"
            >
              <div className="w-10 h-10 rounded-xl bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                <Scissors className="w-5 h-5" />
              </div>
              <div>
                <div className="font-bold text-slate-900 text-sm">컷 편집</div>
                <div className="text-xs text-slate-500">
                  현재 구간: {Math.floor(clip.startTime)}초 ~ {Math.floor(clip.endTime)}초
                </div>
              </div>
            </button>
            {mode === 'cut' && (
              <div className="px-4 pb-4 pt-1 border-t border-slate-100 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-xs text-slate-500">시작 (초)</label>
                    <input
                      type="number"
                      min={0}
                      max={Math.floor(project.duration)}
                      value={editStart}
                      onChange={(e) => setEditStart(Number(e.target.value))}
                      className="w-full mt-1 px-3 py-1.5 text-sm rounded-xl border border-slate-300"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-slate-500">종료 (초)</label>
                    <input
                      type="number"
                      min={1}
                      max={Math.floor(project.duration)}
                      value={editEnd}
                      onChange={(e) => setEditEnd(Number(e.target.value))}
                      className="w-full mt-1 px-3 py-1.5 text-sm rounded-xl border border-slate-300"
                    />
                  </div>
                </div>
                <button
                  onClick={() => handleSaveQuickEdit({ startTime: editStart, endTime: Math.max(editStart + 5, editEnd) })}
                  className="w-full py-2 rounded-xl bg-slate-900 text-white text-sm font-bold cursor-pointer"
                >
                  구간 저장
                </button>
              </div>
            )}
          </div>

          {/* 5. 바로 내보내기 */}
          <div className="pt-2">
            <button
              onClick={handleExport}
              disabled={exporting}
              className="w-full py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-400 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-indigo-200 transition cursor-pointer"
            >
              {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              {exporting ? 'FFmpeg로 쇼츠 MP4 생성 중...' : '이대로 MP4 쇼츠 내보내기'}
            </button>
            {exportedUrl && (
              <a
                href={exportedUrl}
                download
                className="mt-2.5 block w-full py-2.5 text-center rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold text-xs hover:bg-emerald-100 transition"
              >
                ✓ 완성된 MP4 다운로드 (핸드폰/PC 저장)
              </a>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
