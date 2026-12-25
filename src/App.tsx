import React, { useEffect, useState } from 'react';
import { Smartphone, KeyRound, Sparkles, X, Copy, Check, Lock } from 'lucide-react';
import type { HealthStatus, SermonProject, ShortClip } from '../shared/types';
import { UploadScreen } from './components/UploadScreen';
import { ClipsScreen } from './components/ClipsScreen';
import { EditorScreen } from './components/EditorScreen';

// Automatically attach saved app password to all /api requests
const origFetch = window.fetch.bind(window);
window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
  if (url.startsWith('/api')) {
    const pw = localStorage.getItem('sermon_app_pw') || '';
    const headers = new Headers(init?.headers || {});
    if (pw) headers.set('x-app-password', pw);
    return origFetch(input, { ...init, headers });
  }
  return origFetch(input, init);
};

export default function App() {
  const [authChecked, setAuthChecked] = useState(false);
  const [isAuthorized, setIsAuthorized] = useState(true);
  const [pwInput, setPwInput] = useState('');
  const [pwError, setPwError] = useState('');

  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [projects, setProjects] = useState<SermonProject[]>([]);
  const [activeProject, setActiveProject] = useState<SermonProject | null>(null);
  const [editingClip, setEditingClip] = useState<ShortClip | null>(null);
  const [usedDemo, setUsedDemo] = useState(false);

  const [showQrModal, setShowQrModal] = useState(false);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [copied, setCopied] = useState(false);

  const fetchInitial = async () => {
    try {
      const [hRes, pRes] = await Promise.all([fetch('/api/health'), fetch('/api/projects')]);
      if (hRes.ok) setHealth(await hRes.json());
      if (pRes.ok) {
        const list: SermonProject[] = await pRes.json();
        setProjects(list);
        const savedProjId = sessionStorage.getItem('sermon_active_project');
        if (savedProjId) {
          const found = list.find((p) => p.id === savedProjId);
          if (found) setActiveProject(found);
        }
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch('/api/auth/status');
        if (res.ok) {
          const data = await res.json();
          setIsAuthorized(Boolean(data.authorized));
          if (data.authorized) {
            await fetchInitial();
          }
        } else {
          await fetchInitial();
        }
      } catch {
        await fetchInitial();
      } finally {
        setAuthChecked(true);
      }
    })();
  }, []);

  const handleUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwError('');
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: pwInput }),
    });
    if (res.ok) {
      localStorage.setItem('sermon_app_pw', pwInput);
      setIsAuthorized(true);
      setPwInput('');
      await fetchInitial();
    } else {
      setPwError('비밀번호가 일치하지 않습니다.');
    }
  };

  const handleSaveApiKey = async () => {
    const res = await fetch('/api/settings/api-key', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ apiKey: apiKeyInput }),
    });
    if (res.ok) {
      await fetchInitial();
      setShowKeyModal(false);
      setApiKeyInput('');
    }
  };

  // Sync browser/phone back button (<) with in-app navigation
  useEffect(() => {
    const onPopState = () => {
      if (editingClip) {
        setEditingClip(null);
      } else if (activeProject) {
        setActiveProject(null);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [editingClip, activeProject]);

  const openProject = (project: SermonProject, demo = false) => {
    setUsedDemo(demo);
    setActiveProject(project);
    sessionStorage.setItem('sermon_active_project', project.id);
    setProjects((prev) => [project, ...prev.filter((p) => p.id !== project.id)]);
    window.history.pushState({ view: 'clips' }, '');
  };

  const openEditor = (clip: ShortClip) => {
    setEditingClip(clip);
    window.history.pushState({ view: 'editor' }, '');
  };

  const handleProjectReady = (project: SermonProject, demo?: boolean) => {
    setProjects((prev) => [project, ...prev.filter((p) => p.id !== project.id)]);
    openProject(project, Boolean(demo));
  };

  const handleProjectUpdated = (updated: SermonProject) => {
    setActiveProject(updated);
    setProjects((prev) => [updated, ...prev.filter((p) => p.id !== updated.id)]);
  };

  const handleDeleteProject = async (id: string) => {
    const res = await fetch(`/api/projects/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setProjects((prev) => prev.filter((p) => p.id !== id));
    }
  };

  const handleDeleteAllProjects = async () => {
    const res = await fetch('/api/projects', { method: 'DELETE' });
    if (res.ok) {
      setProjects([]);
    }
  };

  const mobileIp = health?.localIps?.[0] || 'localhost';
  const mobileUrl = `http://${mobileIp}:${window.location.port || '5173'}`;

  const copyMobileUrl = () => {
    navigator.clipboard.writeText(mobileUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  if (!authChecked) {
    return null;
  }

  if (!isAuthorized) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <form
          onSubmit={handleUnlock}
          className="bg-white rounded-3xl max-w-xs w-full p-6 shadow-xl border border-slate-200 text-center space-y-4"
        >
          <div className="w-12 h-12 rounded-2xl bg-indigo-100 text-indigo-600 flex items-center justify-center mx-auto">
            <Lock className="w-6 h-6" />
          </div>
          <div>
            <h1 className="font-black text-lg text-slate-900">설교 쇼츠 스튜디오</h1>
            <p className="text-xs text-slate-500 mt-1">개인 전용 접속 비밀번호를 입력해 주세요</p>
          </div>
          <input
            type="password"
            value={pwInput}
            onChange={(e) => setPwInput(e.target.value)}
            placeholder="비밀번호 입력"
            autoFocus
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm text-center focus:border-indigo-500 focus:outline-none"
          />
          {pwError && <p className="text-xs text-rose-600 font-semibold">{pwError}</p>}
          <button
            type="submit"
            className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm cursor-pointer"
          >
            열기
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      {/* Top Header */}
      <header className="sticky top-0 z-30 h-14 bg-white/90 backdrop-blur border-b border-slate-200 px-4 flex items-center justify-between">
        <button
          onClick={() => {
            setEditingClip(null);
            setActiveProject(null);
          }}
          className="flex items-center gap-2 font-black text-slate-900 tracking-tight cursor-pointer whitespace-nowrap text-sm sm:text-base shrink-0"
        >
          <span className="w-8 h-8 rounded-xl bg-indigo-600 text-white flex items-center justify-center">
            <Sparkles className="w-4 h-4" />
          </span>
          <span>설교 쇼츠 스튜디오</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setShowQrModal(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition cursor-pointer"
          >
            <Smartphone className="w-4 h-4 text-indigo-600" />
            <span className="hidden sm:inline">핸드폰 연동</span>
          </button>

          <button
            onClick={() => setShowKeyModal(true)}
            className={`inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap shrink-0 ${
              health?.hasGeminiKey
                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                : 'bg-amber-50 text-amber-700 border border-amber-200'
            }`}
          >
            <KeyRound className="w-3.5 h-3.5" />
            <span>{health?.hasGeminiKey ? 'Gemini 연결됨' : 'API 키 설정'}</span>
          </button>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {editingClip && activeProject ? (
          <EditorScreen
            project={activeProject}
            initialClip={editingClip}
            onBack={() => setEditingClip(null)}
            onProjectUpdated={handleProjectUpdated}
          />
        ) : activeProject ? (
          <ClipsScreen
            project={activeProject}
            usedDemo={usedDemo}
            onBack={() => {
              sessionStorage.removeItem('sermon_active_project');
              setActiveProject(null);
            }}
            onProjectUpdated={handleProjectUpdated}
            onOpenEditor={(clip) => openEditor(clip)}
          />
        ) : (
          <UploadScreen
            projects={projects}
            onProjectReady={handleProjectReady}
            onSelectProject={(p) => openProject(p, false)}
            onDeleteProject={handleDeleteProject}
            onDeleteAllProjects={handleDeleteAllProjects}
          />
        )}
      </main>

      {/* Mobile QR Modal */}
      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-lg text-slate-900 flex items-center gap-2">
                <Smartphone className="w-5 h-5 text-indigo-600" /> 핸드폰으로 바로 연동
              </h3>
              <button onClick={() => setShowQrModal(false)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 mb-4 leading-relaxed">
              PC와 <b>같은 Wi-Fi</b>에 연결된 핸드폰 카메라로 아래 QR 코드를 스캔하면, 폰에서 바로 설교 영상/MP3를 올리거나 완성된 쇼츠를 갤러리에 저장할 수 있습니다.
            </p>
            <div className="bg-slate-50 rounded-2xl p-4 flex justify-center border border-slate-200 mb-4">
              <img
                src={`https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(mobileUrl)}`}
                alt="모바일 접속 QR 코드"
                className="w-48 h-48 rounded-lg"
              />
            </div>
            <div className="flex items-center gap-2 bg-slate-100 rounded-xl px-3 py-2">
              <span className="text-xs font-mono text-slate-700 flex-1 truncate">{mobileUrl}</span>
              <button
                onClick={copyMobileUrl}
                className="text-indigo-600 hover:text-indigo-700 text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? '복사됨' : '복사'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Gemini API Key Modal */}
      {showKeyModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-sm w-full p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-4">
              <h3 className="font-bold text-lg text-slate-900">Google Gemini API 키 설정</h3>
              <button onClick={() => setShowKeyModal(false)} className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 mb-3 leading-relaxed">
              내 PC의 <code>.env</code> 파일에만 안전하게 저장됩니다. 키가 없으면 Google AI Studio에서 무료로 발급받을 수 있습니다.
            </p>
            <input
              type="password"
              value={apiKeyInput}
              onChange={(e) => setApiKeyInput(e.target.value)}
              placeholder="AIzaSy..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm mb-4 focus:border-indigo-500 focus:outline-none"
            />
            <button
              onClick={handleSaveApiKey}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-sm cursor-pointer"
            >
              저장하기
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
