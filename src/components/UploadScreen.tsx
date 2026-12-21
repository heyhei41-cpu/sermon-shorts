import React, { useRef, useState } from 'react';
import {
  FolderUp,
  Youtube,
  Image as ImageIcon,
  Music,
  Film,
  Sparkles,
  Clock,
  CheckCircle2,
  AlertCircle,
  Trash2,
} from 'lucide-react';
import type { SermonProject } from '../../shared/types';

interface UploadScreenProps {
  projects: SermonProject[];
  onProjectReady: (project: SermonProject, usedDemo?: boolean) => void;
  onSelectProject: (project: SermonProject) => void;
  onDeleteProject: (id: string) => void;
  onDeleteAllProjects: () => void;
}

export const UploadScreen: React.FC<UploadScreenProps> = ({
  projects,
  onProjectReady,
  onSelectProject,
  onDeleteProject,
  onDeleteAllProjects,
}) => {
  const [tab, setTab] = useState<'file' | 'youtube' | 'recent'>('file');
  const [mediaFile, setMediaFile] = useState<File | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [youtubeUrl, setYoutubeUrl] = useState('');
  const [subtitleMode, setSubtitleMode] = useState<'full' | 'key'>('key');
  const [status, setStatus] = useState<'idle' | 'uploading' | 'analyzing'>('idle');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');

  const mediaInputRef = useRef<HTMLInputElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);

  const runAutoAnalyze = async (project: SermonProject) => {
    setStatus('analyzing');
    const res = await fetch(`/api/projects/${project.id}/analyze`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ append: false, subtitleMode }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'AI 설교 분석 실패');
    onProjectReady(data.project, data.usedDemo);
  };

  const handleUploadAndAnalyze = async () => {
    if (!mediaFile) {
      setError('설교 영상(.mp4) 또는 오디오(.mp3) 파일을 선택해 주세요.');
      return;
    }
    setError('');
    setStatus('uploading');
    setProgress(15);

    try {
      const formData = new FormData();
      formData.append('media', mediaFile);
      if (imageFile) {
        formData.append('image', imageFile);
      }

      const xhr = new XMLHttpRequest();
      const uploadedProject = await new Promise<SermonProject>((resolve, reject) => {
        xhr.open('POST', '/api/upload');
        const pw = localStorage.getItem('sermon_app_pw') || '';
        if (pw) xhr.setRequestHeader('x-app-password', pw);
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            setProgress(Math.round((e.loaded / e.total) * 100));
          }
        };
        xhr.onload = () => {
          try {
            const json = JSON.parse(xhr.responseText);
            if (xhr.status >= 200 && xhr.status < 300) resolve(json);
            else reject(new Error(json.error || '업로드 실패'));
          } catch {
            reject(new Error('서버 응답 오류'));
          }
        };
        xhr.onerror = () => reject(new Error('네트워크 오류'));
        xhr.send(formData);
      });

      await runAutoAnalyze(uploadedProject);
    } catch (err: any) {
      setError(err?.message || '처리 중 오류가 발생했습니다.');
    } finally {
      setStatus('idle');
      setProgress(0);
    }
  };

  const handleYoutubeSubmit = async () => {
    if (!youtubeUrl.trim()) {
      setError('YouTube 영상 주소를 입력해 주세요.');
      return;
    }
    setError('');
    setStatus('uploading');
    setProgress(40);

    try {
      const res = await fetch('/api/youtube', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: youtubeUrl.trim() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'YouTube 불러오기 실패');
      setProgress(100);
      await runAutoAnalyze(data);
    } catch (err: any) {
      setError(err?.message || 'YouTube 처리 중 오류가 발생했습니다.');
    } finally {
      setStatus('idle');
      setProgress(0);
    }
  };

  const formatSize = (bytes: number) => {
    if (bytes > 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 sm:py-12">
      <div className="text-center mb-8">
        <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-slate-900 leading-tight">
          설교 영상·오디오만 <span className="text-orange-600">올리면</span>
        </h1>
        <p className="mt-2 text-slate-500 text-xs sm:text-base">
          AI가 설교 핵심 구간을 분석해 9:16 쇼츠와 자막을 자동으로 만들어 드립니다.
        </p>
      </div>

      <div className="bg-white rounded-3xl shadow-xl shadow-slate-200/60 border border-slate-200/80 p-5 sm:p-8">
        <div className="flex items-center gap-2.5 mb-5">
          <span className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 font-bold text-sm flex items-center justify-center">
            1
          </span>
          <div>
            <h2 className="font-bold text-slate-900 text-lg">설교 원본 등록</h2>
            <p className="text-xs text-slate-500">영상(MP4), 오디오(MP3) + 배경 이미지, 또는 YouTube 링크를 선택하세요</p>
          </div>
        </div>

        {/* 3 Option Cards */}
        <div className="grid grid-cols-3 gap-2.5 sm:gap-4 mb-6">
          <button
            onClick={() => setTab('file')}
            className={`text-left p-3 sm:p-4 rounded-2xl border-2 transition cursor-pointer ${
              tab === 'file'
                ? 'border-indigo-600 bg-indigo-50/60'
                : 'border-slate-200 hover:border-slate-300 bg-white'
            }`}
          >
            <FolderUp className={`w-5 h-5 mb-2 ${tab === 'file' ? 'text-indigo-600' : 'text-amber-500'}`} />
            <div className="font-bold text-sm text-slate-900">파일 업로드</div>
            <div className="text-[11px] text-slate-500 mt-0.5">MP4 영상 / MP3 오디오</div>
          </button>

          <button
            onClick={() => setTab('youtube')}
            className={`text-left p-3 sm:p-4 rounded-2xl border-2 transition cursor-pointer ${
              tab === 'youtube'
                ? 'border-indigo-600 bg-indigo-50/60'
                : 'border-slate-200 hover:border-slate-300 bg-white'
            }`}
          >
            <Youtube className={`w-5 h-5 mb-2 ${tab === 'youtube' ? 'text-indigo-600' : 'text-red-500'}`} />
            <div className="font-bold text-sm text-slate-900">YouTube 링크</div>
            <div className="text-[11px] text-slate-500 mt-0.5">유튜브 주소로 등록</div>
          </button>

          <button
            onClick={() => setTab('recent')}
            className={`text-left p-3 sm:p-4 rounded-2xl border-2 transition cursor-pointer ${
              tab === 'recent'
                ? 'border-indigo-600 bg-indigo-50/60'
                : 'border-slate-200 hover:border-slate-300 bg-white'
            }`}
          >
            <Clock className={`w-5 h-5 mb-2 ${tab === 'recent' ? 'text-indigo-600' : 'text-emerald-500'}`} />
            <div className="font-bold text-sm text-slate-900">최근 작업</div>
            <div className="text-[11px] text-slate-500 mt-0.5">{projects.length}개의 설교</div>
          </button>
        </div>

        {/* Tab 1: File Upload */}
        {tab === 'file' && (
          <div className="space-y-4">
            <div
              onClick={() => mediaInputRef.current?.click()}
              className="border-2 border-dashed border-slate-300 hover:border-indigo-400 rounded-2xl p-6 sm:p-8 text-center cursor-pointer transition bg-slate-50/70"
            >
              <input
                ref={mediaInputRef}
                type="file"
                accept="video/*,audio/*,.mp4,.mov,.mkv,.mp3,.m4a,.wav"
                className="hidden"
                onChange={(e) => setMediaFile(e.target.files?.[0] || null)}
              />
              {mediaFile ? (
                <div className="flex items-center gap-3 bg-white px-4 py-3.5 rounded-2xl shadow-md border border-slate-200 max-w-full overflow-hidden">
                  <div className="w-11 h-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center font-bold text-xs shrink-0">
                    {mediaFile.name.toLowerCase().endsWith('.mp3') || mediaFile.type.startsWith('audio/') ? (
                      <Music className="w-5 h-5" />
                    ) : (
                      <Film className="w-5 h-5" />
                    )}
                  </div>
                  <div className="text-left min-w-0 flex-1">
                    <div className="font-bold text-sm text-slate-900 truncate">
                      {mediaFile.name}
                    </div>
                    <div className="text-xs text-slate-500">{formatSize(mediaFile.size)}</div>
                  </div>
                </div>
              ) : (
                <div>
                  <div className="w-12 h-12 rounded-2xl bg-indigo-100 text-indigo-600 flex items-center justify-center mx-auto mb-3">
                    <FolderUp className="w-6 h-6" />
                  </div>
                  <p className="font-semibold text-slate-800">
                    설교 영상(MP4) 또는 오디오(MP3) 파일을 선택하세요
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    최대 4GB 지원 · 핸드폰에서도 바로 업로드 가능
                  </p>
                </div>
              )}
            </div>

            {/* Optional Background Image Upload */}
            <div
              onClick={() => imageInputRef.current?.click()}
              className="flex items-center justify-between gap-3 p-4 rounded-2xl border border-slate-200 hover:border-indigo-300 bg-white cursor-pointer transition"
            >
              <input
                ref={imageInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => setImageFile(e.target.files?.[0] || null)}
              />
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <ImageIcon className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-slate-800">
                    배경 이미지 추가 <span className="text-xs font-normal text-slate-400">(MP3 업로드 시 추천 · 선택)</span>
                  </div>
                  <div className="text-xs text-slate-500">
                    {imageFile ? `선택됨: ${imageFile.name}` : '목사님 사진, 교회 배경 등 JPG/PNG 이미지'}
                  </div>
                </div>
              </div>
              {imageFile && <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" />}
            </div>

            {/* Subtitle Mode Selector */}
            <div className="flex items-center justify-between gap-2 p-2.5 rounded-2xl bg-slate-50 border border-slate-200">
              <span className="text-xs font-bold text-slate-600 pl-1.5 whitespace-nowrap">자막 스타일</span>
              <div className="flex gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setSubtitleMode('key')}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                    subtitleMode === 'key'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-white text-slate-600 border border-slate-200'
                  }`}
                >
                  핵심 자막만
                </button>
                <button
                  type="button"
                  onClick={() => setSubtitleMode('full')}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                    subtitleMode === 'full'
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-white text-slate-600 border border-slate-200'
                  }`}
                >
                  전체 받아쓰기
                </button>
              </div>
            </div>

            <button
              onClick={handleUploadAndAnalyze}
              disabled={status !== 'idle' || !mediaFile}
              className="w-full py-3.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 disabled:bg-slate-300 text-white font-bold text-base flex items-center justify-center gap-2 transition shadow-lg shadow-indigo-200 cursor-pointer"
            >
              <Sparkles className="w-5 h-5" />
              {status === 'uploading'
                ? `업로드 중... (${progress}%)`
                : status === 'analyzing'
                  ? 'AI가 설교 핵심 구간을 자동 분석 중입니다...'
                  : '올리고 AI 쇼츠 자동 생성하기'}
            </button>
          </div>
        )}

        {/* Tab 2: YouTube */}
        {tab === 'youtube' && (
          <div className="space-y-4">
            <input
              type="url"
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=..."
              className="w-full px-4 py-3.5 rounded-2xl border border-slate-300 focus:border-indigo-500 focus:outline-none text-sm"
            />
            <button
              onClick={handleYoutubeSubmit}
              disabled={status !== 'idle' || !youtubeUrl.trim()}
              className="w-full py-3.5 rounded-2xl bg-red-600 hover:bg-red-700 disabled:bg-slate-300 text-white font-bold text-base flex items-center justify-center gap-2 transition cursor-pointer"
            >
              <Sparkles className="w-5 h-5" />
              {status === 'uploading'
                ? 'YouTube 영상 불러오는 중...'
                : status === 'analyzing'
                  ? 'AI가 설교 핵심 구간을 자동 분석 중입니다...'
                  : 'YouTube 불러와서 AI 쇼츠 자동 생성'}
            </button>
          </div>
        )}

        {/* Tab 3: Recent */}
        {tab === 'recent' && (
          <div className="space-y-2.5">
            {projects.length > 0 && (
              <div className="flex justify-end">
                <button
                  onClick={() => {
                    if (window.confirm('최근 작업 목록을 모두 삭제할까요?')) {
                      onDeleteAllProjects();
                    }
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-xs font-bold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" /> 전체 삭제
                </button>
              </div>
            )}
            <div className="space-y-2.5 max-h-72 overflow-y-auto">
              {projects.length === 0 ? (
                <p className="text-center text-sm text-slate-400 py-8">아직 등록된 설교가 없습니다.</p>
              ) : (
                projects.map((p) => (
                  <div
                    key={p.id}
                    className="w-full flex items-center justify-between p-3 rounded-2xl border border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 transition gap-2"
                  >
                    <button
                      onClick={() => onSelectProject(p)}
                      className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
                    >
                      <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                        {p.mediaType === 'audio' ? <Music className="w-5 h-5" /> : <Film className="w-5 h-5" />}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-sm text-slate-900 truncate">{p.name}</div>
                        <div className="text-xs text-slate-500">
                          쇼츠 {p.clips.length}개 · {Math.round(p.duration / 60)}분 {Math.round(p.duration % 60)}초
                        </div>
                      </div>
                    </button>
                    <button
                      onClick={() => {
                        if (window.confirm(`"${p.name}" 작업을 삭제할까요?`)) {
                          onDeleteProject(p.id);
                        }
                      }}
                      className="p-2 rounded-xl text-slate-400 hover:text-rose-600 hover:bg-rose-50 transition cursor-pointer shrink-0"
                      title="삭제"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Progress Bar */}
        {status !== 'idle' && (
          <div className="mt-5">
            <div className="h-2.5 bg-slate-100 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  status === 'analyzing' ? 'bg-orange-500 animate-pulse w-full' : 'bg-indigo-600'
                }`}
                style={status === 'uploading' ? { width: `${progress}%` } : undefined}
              />
            </div>
            <p className="text-xs text-center text-slate-500 mt-2">
              {status === 'analyzing'
                ? 'Gemini AI가 설교 음성을 듣고 핵심 메시지, 성경 구절, 자막을 추출하고 있습니다...'
                : '파일을 안전하게 전송하고 있습니다...'}
            </p>
          </div>
        )}

        {error && (
          <div className="mt-4 p-3.5 rounded-2xl bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
      </div>
    </div>
  );
};
