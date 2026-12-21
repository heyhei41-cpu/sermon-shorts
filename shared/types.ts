export type MediaType = 'video' | 'audio';

export type BrandTemplateId = 'basic' | 'white' | 'cinema' | 'coral';

export type FontStyleId = 'noto-serif' | 'noto-sans' | 'gowun-batang';

export interface SubtitleItem {
  id: string;
  start: number; // seconds relative to clip start (0..clipDuration)
  end: number;   // seconds relative to clip start
  text: string;
}

export interface ClipStyle {
  fontStyle: FontStyleId;
  highlightColor: string;
  captionColor?: string;
  template: BrandTemplateId;
  showTitle: boolean;
  showVerse: boolean;
  showCaptions: boolean;
  keepCaption?: boolean;    // keep last caption visible until the next one
  captionFontSize?: number; // px in preview (default 15)
  titleFontSize?: number;   // px in preview (default 18)
  letterSpacing?: number;   // px (default 0)
  captionBottom?: number;   // % from bottom (default 18)
  titleTop?: number;        // % from top (default 8)
  warmAudio?: boolean;      // soften harsh phone mic recordings on export
  aspectRatio?: '9:16' | '16:9';
}

export interface ShortClip {
  id: string;
  title: string;
  verse: string;
  summary: string;
  startTime: number; // seconds in original media
  endTime: number;   // seconds in original media
  deletedRanges?: { start: number; end: number }[]; // relative seconds cut from audio/video
  subtitles: SubtitleItem[];
  style: ClipStyle;
  customImageUrl?: string; // optional override image for this clip
  exportedUrl?: string;
}

export interface SermonProject {
  id: string;
  name: string;
  mediaType: MediaType;
  mediaUrl: string;
  mediaPath: string;
  imageUrl?: string;
  imagePath?: string;
  duration: number;
  fileSize: number;
  createdAt: string;
  clips: ShortClip[];
}

export interface HealthStatus {
  ffmpeg: boolean;
  ytDlp: boolean;
  hasGeminiKey: boolean;
  localIps?: string[];
}
