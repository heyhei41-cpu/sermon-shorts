import React, { useEffect, useRef, useState } from 'react';
import { Play, Pause, Volume2, VolumeX, Music } from 'lucide-react';
import type { SermonProject, ShortClip } from '../../shared/types';

interface ShortPreviewProps {
  project: SermonProject;
  clip: ShortClip;
  currentTime?: number; // relative 0..clipDuration
  onTimeUpdate?: (relativeTime: number) => void;
  onTitleTopChange?: (topPct: number) => void;
  onCaptionBottomChange?: (bottomPct: number) => void;
  compact?: boolean;
}

export const ShortPreview: React.FC<ShortPreviewProps> = ({
  project,
  clip,
  currentTime: controlledTime,
  onTimeUpdate,
  onTitleTopChange,
  onCaptionBottomChange,
  compact = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mediaRef = useRef<HTMLVideoElement | HTMLAudioElement | null>(null);
  const draggingTitleRef = useRef(false);
  const draggingCaptionRef = useRef(false);
  const isSeekingRef = useRef(false);
  const pendingSeekRef = useRef<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [relTime, setRelTime] = useState(0);

  const clipDuration = Math.max(1, clip.endTime - clip.startTime);

  // Sync external seek (only when not actively dragging slider)
  useEffect(() => {
    if (isSeekingRef.current) return;
    if (controlledTime !== undefined && mediaRef.current) {
      const target = clip.startTime + controlledTime;
      if (mediaRef.current.readyState >= 1 && Math.abs(mediaRef.current.currentTime - target) > 0.5) {
        mediaRef.current.currentTime = target;
        setRelTime(controlledTime);
      }
    }
  }, [controlledTime, clip.startTime]);

  // Reset when clip changes
  useEffect(() => {
    if (mediaRef.current) {
      mediaRef.current.pause();
      mediaRef.current.currentTime = clip.startTime;
      setIsPlaying(false);
      setRelTime(0);
    }
  }, [clip.id, clip.startTime]);

  const handleTimeUpdate = () => {
    const el = mediaRef.current;
    if (!el || isSeekingRef.current) return;
    const rel = Math.max(0, el.currentTime - clip.startTime);

    // Skip over deleted audio/video ranges during preview
    const hitCut = (clip.deletedRanges || []).find((r) => rel >= r.start && rel < r.end - 0.05);
    if (hitCut) {
      el.currentTime = clip.startTime + hitCut.end;
      return;
    }

    if (el.currentTime >= clip.endTime) {
      el.currentTime = clip.startTime;
      el.pause();
      setIsPlaying(false);
      setRelTime(0);
      onTimeUpdate?.(0);
      return;
    }
    setRelTime(rel);
    onTimeUpdate?.(rel);
  };

  const togglePlay = () => {
    const el = mediaRef.current;
    if (!el) return;
    if (el.paused) {
      if (pendingSeekRef.current !== null) {
        el.currentTime = pendingSeekRef.current;
        pendingSeekRef.current = null;
      } else if (el.currentTime < clip.startTime || el.currentTime >= clip.endTime) {
        el.currentTime = clip.startTime + relTime;
      }
      el.playbackRate = playbackRate;
      el.play().catch(() => {});
      setIsPlaying(true);
    } else {
      el.pause();
      setIsPlaying(false);
    }
  };

  const cyclePlaybackRate = () => {
    const rates = [1, 1.25, 1.5, 2];
    const next = rates[(rates.indexOf(playbackRate) + 1) % rates.length];
    setPlaybackRate(next);
    if (mediaRef.current) {
      mediaRef.current.playbackRate = next;
    }
  };

  const toggleMute = () => {
    if (mediaRef.current) {
      mediaRef.current.muted = !isMuted;
      setIsMuted(!isMuted);
    }
  };

  const activeSubtitle = (() => {
    const exact = clip.subtitles.find((s) => relTime >= s.start && relTime <= s.end);
    if (exact) return exact;
    if (clip.style.keepCaption && clip.subtitles.length > 0) {
      const sorted = [...clip.subtitles].sort((a, b) => a.start - b.start);
      const prev = [...sorted].reverse().find((s) => relTime >= s.start);
      return prev || sorted[0];
    }
    return undefined;
  })();

  const fontClass =
    clip.style.fontStyle === 'noto-serif'
      ? 'font-noto-serif'
      : clip.style.fontStyle === 'gowun-batang'
        ? 'font-gowun-batang'
        : 'font-noto-sans';

  const templateBg =
    clip.style.template === 'white'
      ? 'bg-white text-slate-900'
      : clip.style.template === 'cinema'
        ? 'bg-black text-white'
        : clip.style.template === 'coral'
          ? 'bg-gradient-to-b from-orange-950 via-stone-900 to-orange-950 text-amber-50'
          : 'bg-slate-950 text-white';

  const captionBoxClass =
    clip.style.template === 'white'
      ? 'bg-white/90 text-slate-900 shadow-lg px-3.5 py-1.5 rounded-lg'
      : clip.style.template === 'coral'
        ? 'bg-orange-950/85 text-amber-50 border border-orange-400/60 shadow-lg px-3.5 py-1.5 rounded-lg'
        : clip.style.template === 'cinema'
          ? 'bg-black/75 text-white border-y border-white/25 px-3.5 py-1.5 rounded-lg'
          : 'text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.95)] [text-shadow:_0_1px_4px_rgb(0_0_0_/_95%),_0_0_2px_rgb(0_0_0_/_100%)]';

  const isLetterbox = clip.style.template === 'cinema' || clip.style.template === 'white';
  const bgImage = clip.customImageUrl || project.imageUrl;

  const isLandscape = clip.style.aspectRatio === '16:9';

  return (
    <div
      ref={containerRef}
      className={`relative ${
        isLandscape
          ? 'aspect-video w-full max-w-[340px] sm:max-w-[460px]'
          : `aspect-[9/16] ${compact ? 'w-[185px] sm:w-[230px] lg:w-[290px]' : 'w-[260px] sm:w-[300px]'}`
      } rounded-2xl overflow-hidden shadow-2xl border border-slate-200/80 select-none ${templateBg} ${fontClass}`}
    >
      {/* Media layer */}
      {project.mediaType === 'video' ? (
        <video
          ref={mediaRef as React.RefObject<HTMLVideoElement>}
          src={project.mediaUrl}
          preload="auto"
          onLoadedMetadata={() => {
            if (mediaRef.current && pendingSeekRef.current !== null) {
              mediaRef.current.currentTime = pendingSeekRef.current;
              pendingSeekRef.current = null;
            }
          }}
          onTimeUpdate={handleTimeUpdate}
          playsInline
          className={`absolute inset-0 w-full h-full ${isLetterbox ? 'object-contain' : 'object-cover'}`}
        />
      ) : (
        <>
          <audio
            ref={mediaRef as React.RefObject<HTMLAudioElement>}
            src={project.mediaUrl}
            preload="auto"
            onLoadedMetadata={() => {
              if (mediaRef.current && pendingSeekRef.current !== null) {
                mediaRef.current.currentTime = pendingSeekRef.current;
                pendingSeekRef.current = null;
              }
            }}
            onTimeUpdate={handleTimeUpdate}
          />
          {bgImage ? (
            <img
              src={bgImage}
              alt="배경 이미지"
              className="absolute inset-0 w-full h-full object-cover brightness-75"
            />
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center opacity-25">
              <Music className="w-16 h-16 mb-2" />
              <span className="text-xs">오디오 설교 모드</span>
            </div>
          )}
        </>
      )}

      {/* Subtle gradient overlays for readability */}
      <div className="pointer-events-none absolute inset-x-0 top-0 h-36 bg-gradient-to-b from-black/75 via-black/30 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

      {/* Top Title & Bible Verse (draggable when onTitleTopChange is provided) */}
      <div
        onPointerDown={(e) => {
          if (!onTitleTopChange) return;
          draggingTitleRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (!draggingTitleRef.current || !onTitleTopChange || !containerRef.current) return;
          const rect = containerRef.current.getBoundingClientRect();
          const pct = Math.round(((e.clientY - rect.top) / rect.height) * 100);
          onTitleTopChange(Math.max(2, Math.min(65, pct)));
        }}
        onPointerUp={(e) => {
          if (!draggingTitleRef.current) return;
          draggingTitleRef.current = false;
          e.currentTarget.releasePointerCapture(e.pointerId);
        }}
        className={`absolute inset-x-4 text-center ${
          onTitleTopChange ? 'cursor-ns-resize touch-none active:scale-[1.02] transition-transform' : 'pointer-events-none'
        }`}
        style={{ top: `${clip.style.titleTop ?? 8}%` }}
        title={onTitleTopChange ? '위아래로 드래그해서 제목 위치 이동' : undefined}
      >
        {clip.style.showTitle && clip.title && (
          <h3
            className="font-bold leading-snug drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]"
            style={{
              color: clip.style.highlightColor || '#FACC15',
              fontSize: `${clip.style.titleFontSize ?? 18}px`,
            }}
          >
            {clip.title}
          </h3>
        )}
        {clip.style.showVerse && clip.verse && (
          <p className="mt-1.5 text-xs font-medium text-white/90 drop-shadow">
            {clip.verse}
          </p>
        )}
      </div>

      {/* Bottom Caption (draggable when onCaptionBottomChange is provided) */}
      {clip.style.showCaptions && (
        <div
          onPointerDown={(e) => {
            if (!onCaptionBottomChange) return;
            draggingCaptionRef.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            if (!draggingCaptionRef.current || !onCaptionBottomChange || !containerRef.current) return;
            const rect = containerRef.current.getBoundingClientRect();
            const bottomPct = Math.round(((rect.bottom - e.clientY) / rect.height) * 100);
            onCaptionBottomChange(Math.max(8, Math.min(70, bottomPct)));
          }}
          onPointerUp={(e) => {
            if (!draggingCaptionRef.current) return;
            draggingCaptionRef.current = false;
            e.currentTarget.releasePointerCapture(e.pointerId);
          }}
          className={`absolute inset-x-4 text-center ${
            onCaptionBottomChange ? 'cursor-ns-resize touch-none active:scale-[1.02] transition-transform' : 'pointer-events-none'
          }`}
          style={{ bottom: `${clip.style.captionBottom ?? 18}%` }}
          title={onCaptionBottomChange ? '위아래로 드래그해서 자막 위치 이동' : undefined}
        >
          {(() => {
            const displaySub = activeSubtitle || (!isPlaying && relTime === 0 ? clip.subtitles[0] : undefined);
            if (!displaySub) return null;
            return (
              <span
                className={`inline-block font-bold leading-snug transition-all ${captionBoxClass}`}
                style={{
                  color: clip.style.captionColor || (clip.style.template === 'white' ? '#0F172A' : '#FFFFFF'),
                  fontSize: `${clip.style.captionFontSize ?? 15}px`,
                  letterSpacing: `${clip.style.letterSpacing ?? 0}px`,
                  borderBottom:
                    clip.style.template === 'basic'
                      ? undefined
                      : `3px solid ${clip.style.captionColor || clip.style.highlightColor || '#FACC15'}`,
                }}
              >
                {displaySub.text}
              </span>
            );
          })()}
        </div>
      )}

      {/* Controls */}
      <div className="absolute inset-x-2 bottom-2.5 flex items-center gap-1.5 bg-black/55 backdrop-blur-sm rounded-full px-2.5 py-1 text-white text-[11px] overflow-hidden">
        <button
          onClick={togglePlay}
          className="p-0.5 hover:text-amber-300 transition cursor-pointer shrink-0"
          title={isPlaying ? '일시정지' : '재생'}
        >
          {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
        </button>
        <input
          type="range"
          min={0}
          max={clipDuration}
          step={0.1}
          value={Math.min(clipDuration, relTime)}
          onPointerDown={() => {
            isSeekingRef.current = true;
          }}
          onPointerUp={() => {
            isSeekingRef.current = false;
          }}
          onPointerCancel={() => {
            isSeekingRef.current = false;
          }}
          onTouchEnd={() => {
            isSeekingRef.current = false;
          }}
          onChange={(e) => {
            const nextRel = Number(e.target.value);
            const target = clip.startTime + nextRel;
            setRelTime(nextRel);
            if (mediaRef.current) {
              if (mediaRef.current.readyState >= 1) {
                mediaRef.current.currentTime = target;
              } else {
                pendingSeekRef.current = target;
              }
            }
            onTimeUpdate?.(nextRel);
          }}
          className="flex-1 min-w-0 h-3 accent-indigo-400 cursor-pointer"
        />
        <span className="tabular-nums text-[10px] opacity-90 shrink-0">
          {Math.floor(relTime)}s/{Math.floor(clipDuration)}s
        </span>
        <button
          onClick={cyclePlaybackRate}
          className="px-1.5 py-0.5 rounded bg-white/15 hover:bg-white/25 text-[10px] font-bold tabular-nums cursor-pointer shrink-0"
          title="재생 배속 변경"
        >
          {playbackRate}x
        </button>
        <button
          onClick={toggleMute}
          className="p-0.5 hover:text-amber-300 transition cursor-pointer shrink-0"
          title={isMuted ? '음소거 해제' : '음소거'}
        >
          {isMuted ? <VolumeX className="w-3 h-3" /> : <Volume2 className="w-3 h-3" />}
        </button>
      </div>
    </div>
  );
};
