import React, { useEffect, useState } from 'react';
import {
  AbsoluteFill,
  Sequence,
  OffthreadVideo,
  Audio,
  interpolate,
  useCurrentFrame,
  spring,
} from 'remotion';
import type { VideoConfig, StickerConfig } from './types';
import { getBgmTrackById, getDefaultBgmTrack } from './bgm';
import Subtitle from './components/AnimatedSubtitle';
import ColorGrade from './components/ColorGrade';
import KenBurns from './components/KenBurns';
import StickerLayer from './components/StickerLayer';
import ProgressBar from './components/ProgressBar';
import BrandWatermark from './components/BrandWatermark';
import CtaOverlay from './components/CtaOverlay';

/**
 * 获取音频真实时长（秒）。
 * 用原生 Audio 元素解析元数据，加载失败或未加载完成时返回 0。
 * 注：当前 Remotion 版本未内置 useAudioDuration，此处用 Web API 等价实现。
 */
function useAudioDuration(src: string): number {
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const audio = new (Audio as unknown as new () => HTMLAudioElement)();
    audio.preload = 'metadata';
    audio.src = src;

    const onLoaded = (): void => {
      if (!cancelled && Number.isFinite(audio.duration) && audio.duration > 0) {
        setDuration(audio.duration);
      }
    };
    const onError = (): void => {
      // 加载失败时保持 0，由调用方 fallback 到配置时长
    };

    audio.addEventListener('loadedmetadata', onLoaded);
    audio.addEventListener('error', onError);

    return () => {
      cancelled = true;
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.removeEventListener('error', onError);
      audio.src = '';
    };
  }, [src]);

  return duration;
}

interface AudioErrorBoundaryProps {
  children: React.ReactNode;
}

interface AudioErrorBoundaryState {
  hasError: boolean;
}

class AudioErrorBoundary extends React.Component<
  AudioErrorBoundaryProps,
  AudioErrorBoundaryState
> {
  constructor(props: AudioErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError(): AudioErrorBoundaryState {
    return { hasError: true };
  }

  componentDidCatch(error: Error): void {
    console.warn('[BGM] 音频加载失败，已降级为无 BGM 渲染:', error?.message ?? String(error));
  }

  render(): React.ReactNode {
    if (this.state.hasError) {
      return null;
    }
    return this.props.children;
  }
}

const TRANSITION_FRAMES = 18;
const BGM_VOLUME_DEFAULT = 0.3;
const BGM_VOLUME_DUCKED = 0.15;
const BGM_FADE_FRAMES = 25;
const BGM_DUCKING_TRANSITION_FRAMES = 10;
const BGM_CROSSFADE_FRAMES = 10;

const IntroScene: React.FC<{ durationInFrames: number; brandName: string }> = ({
  durationInFrames,
  brandName,
}) => {
  const frame = useCurrentFrame();
  const scale = spring({
    frame,
    fps: 25,
    config: { damping: 12, mass: 0.6 } as Record<string, number>,
  });
  const opacity = interpolate(
    frame,
    [0, 8, durationInFrames - 8, durationInFrames],
    [0, 1, 1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
  );

  return (
    <AbsoluteFill style={{ backgroundColor: '#1A1410', justifyContent: 'center', alignItems: 'center', opacity }}>
      <div
        style={{
          transform: `scale(${scale})`,
          color: '#FDE8DF',
          fontSize: 56,
          fontWeight: 800,
          fontFamily: "'Syne', 'PingFang SC', sans-serif",
          letterSpacing: '-0.02em',
        }}
      >
        {brandName || 'AI Video'}
      </div>
      <div
        style={{
          position: 'absolute',
          bottom: 120,
          color: 'rgba(253, 232, 223, 0.6)',
          fontSize: 18,
          fontFamily: "'DM Sans', sans-serif",
        }}
      >
        精彩即将开始
      </div>
    </AbsoluteFill>
  );
};

const OutroScene: React.FC<{ durationInFrames: number; brandName: string }> = ({
  durationInFrames,
  brandName,
}) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(
    frame,
    [0, 8, durationInFrames - 8, durationInFrames],
    [0, 1, 1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
  );

  return (
    <AbsoluteFill style={{ backgroundColor: '#1A1410', justifyContent: 'center', alignItems: 'center', opacity }}>
      <div
        style={{
          color: '#FDE8DF',
          fontSize: 36,
          fontWeight: 700,
          fontFamily: "'Syne', 'PingFang SC', sans-serif",
          letterSpacing: '-0.02em',
        }}
      >
        {brandName || 'Thanks for watching'}
      </div>
      <div
        style={{
          marginTop: 20,
          color: 'rgba(253, 232, 223, 0.5)',
          fontSize: 16,
        }}
      >
        关注获取更多精彩内容
      </div>
    </AbsoluteFill>
  );
};

const GlitchOverlay: React.FC<{ progress: number }> = ({ progress }) => {
  const intensity = 1 - Math.abs(progress - 0.5) * 2;
  const shift = intensity * 8;

  return (
    <AbsoluteFill
      style={{
        mixBlendMode: 'screen',
        opacity: intensity * 0.5,
        pointerEvents: 'none',
      }}
    >
      <AbsoluteFill
        style={{
          background: 'rgba(255, 0, 0, 0.08)',
          transform: `translateX(${-shift}px)`,
        }}
      />
      <AbsoluteFill
        style={{
          background: 'rgba(0, 255, 255, 0.08)',
          transform: `translateX(${shift}px)`,
        }}
      />
      <div
        style={{
          position: 'absolute',
          top: `${30 + intensity * 20}%`,
          left: 0,
          width: '100%',
          height: 3,
          background: 'rgba(255,255,255,0.15)',
          transform: `translateX(${shift * 2}px)`,
        }}
      />
    </AbsoluteFill>
  );
};

const ShotItem: React.FC<{
  videoUrl: string;
  audioUrl: string;
  subtitle: string;
  subtitleChinese?: string;
  durationInFrames: number;
  showChineseSubtitle: boolean;
  width: number;
  height: number;
  transitionStyle: VideoConfig['transitionStyle'];
  transitionFrames: number;
  isFirst: boolean;
  isLast: boolean;
  subtitleAnimation: VideoConfig['subtitleAnimation'];
  subtitleStyle?: VideoConfig['subtitleStyle'];
  subtitlePosition?: VideoConfig['subtitlePosition'];
  subtitleHighlightColor?: VideoConfig['subtitleHighlightColor'];
  subtitleLanguage?: VideoConfig['subtitleLanguage'];
  enableKenBurns: boolean;
  colorPreset: VideoConfig['colorPreset'];
  stickers: StickerConfig[];
  highlights?: string[];
  ttsVoiceId?: string;
  shotStickers?: StickerConfig[];
}> = ({
  videoUrl,
  audioUrl,
  subtitle,
  subtitleChinese,
  durationInFrames,
  showChineseSubtitle,
  width,
  height,
  transitionStyle,
  transitionFrames,
  isFirst,
  isLast,
  subtitleAnimation,
  subtitleStyle = 'simple',
  enableKenBurns,
  colorPreset,
  stickers,
  highlights = [],
  ttsVoiceId: _ttsVoiceId,
  shotStickers = [],
  subtitlePosition,
  subtitleHighlightColor,
  subtitleLanguage,
}) => {
  const frame = useCurrentFrame();

  let opacity = 1;
  let translateX = 0;
  let translateY = 0;
  let scale = 1;
  let brightnessOverlay = 0;
  let blurAmount = 0;
  let glitchProgress = 0;

  if (transitionStyle !== 'none') {
    if (!isFirst && frame < transitionFrames) {
      const progress = frame / transitionFrames;
      switch (transitionStyle) {
        case 'fade':
          opacity = progress;
          break;
        case 'dissolve':
          opacity = progress;
          brightnessOverlay = (1 - progress) * 0.15;
          scale = 1.01 - 0.01 * progress;
          break;
        case 'zoom':
          opacity = progress;
          scale = 1.1 - 0.1 * progress;
          break;
        case 'push-left':
          opacity = 0.3 + 0.7 * progress;
          translateX = width * (1 - progress);
          break;
        case 'slide-up':
          opacity = progress;
          translateY = height * (1 - progress);
          break;
        case 'slide-down':
          opacity = progress;
          translateY = -height * (1 - progress);
          break;
        case 'blur-fade':
          opacity = progress;
          blurAmount = (1 - progress) * 12;
          break;
        case 'glitch':
          opacity = progress;
          glitchProgress = 1 - progress;
          scale = 1.02 - 0.02 * progress;
          break;
      }
    }

    if (!isLast && frame >= durationInFrames - transitionFrames) {
      const progress = (frame - (durationInFrames - transitionFrames)) / transitionFrames;
      switch (transitionStyle) {
        case 'fade':
          opacity = 1 - progress;
          break;
        case 'dissolve':
          opacity = 1 - progress;
          brightnessOverlay = progress * 0.15;
          scale = 1 + 0.01 * progress;
          break;
        case 'zoom':
          opacity = 1 - progress;
          scale = 1 - 0.1 * progress;
          break;
        case 'push-left':
          opacity = 1 - 0.7 * progress;
          translateX = -width * progress;
          break;
        case 'slide-up':
          opacity = 1 - progress;
          translateY = -height * progress;
          break;
        case 'slide-down':
          opacity = 1 - progress;
          translateY = height * progress;
          break;
        case 'blur-fade':
          opacity = 1 - progress;
          blurAmount = progress * 12;
          break;
        case 'glitch':
          opacity = 1 - progress;
          glitchProgress = progress;
          scale = 1 + 0.02 * progress;
          break;
      }
    }
  }

  const videoContent = (
    <AbsoluteFill
      style={{
        opacity,
        transform: `translate(${translateX}px, ${translateY}px) scale(${scale})`,
        filter: blurAmount > 0 ? `blur(${blurAmount}px)` : undefined,
      }}
    >
      <AbsoluteFill style={{ backgroundColor: '#000' }} />
      <AbsoluteFill>
        <OffthreadVideo
          src={videoUrl}
          endAt={durationInFrames}
          style={{ width: '100%', height: '100%', objectFit: 'contain' } as React.CSSProperties}
        />
      </AbsoluteFill>
      {brightnessOverlay > 0 && (
        <AbsoluteFill
          style={{
            backgroundColor: 'white',
            opacity: brightnessOverlay,
            mixBlendMode: 'screen',
          }}
        />
      )}
      {transitionStyle === 'glitch' && glitchProgress > 0 && (
        <GlitchOverlay progress={glitchProgress} />
      )}
    </AbsoluteFill>
  );

  const gradedContent =
    colorPreset !== 'none' ? (
      <ColorGrade preset={colorPreset}>{videoContent}</ColorGrade>
    ) : (
      videoContent
    );

  const kenBurnsContent = enableKenBurns ? (
    <KenBurns durationInFrames={durationInFrames} intensity={0.08} direction="zoom-in">
      {gradedContent}
    </KenBurns>
  ) : (
    gradedContent
  );

  return (
    <AbsoluteFill>
      {kenBurnsContent}
      {audioUrl && <Audio src={audioUrl} />}
      {subtitle && (
        <Subtitle
          text={subtitle}
          durationInFrames={durationInFrames}
          chineseText={showChineseSubtitle && subtitleChinese ? subtitleChinese : undefined}
          animation={subtitleAnimation}
          highlights={highlights}
          position={subtitlePosition}
          highlightColor={subtitleHighlightColor}
          language={subtitleLanguage}
          style={subtitleStyle}
        />
      )}
      {stickers.length > 0 && (
        <StickerLayer stickers={stickers} shotDuration={durationInFrames} />
      )}
      {shotStickers.length > 0 && (
        <StickerLayer stickers={shotStickers} shotDuration={durationInFrames} />
      )}
    </AbsoluteFill>
  );
};

interface BgmLoopProps {
  trackUrl: string;
  trackDurationSeconds: number;
  totalFrames: number;
  fps: number;
  baseVolume: number;
  vocalRanges: Array<{ start: number; end: number }>;
}

const BgmLoop: React.FC<BgmLoopProps> = ({
  trackUrl,
  trackDurationSeconds,
  totalFrames,
  fps,
  baseVolume,
  vocalRanges,
}) => {
  // 获取真实音频时长，加载/解析失败时回退到配置预估值
  const actualDuration = useAudioDuration(trackUrl);
  const effectiveDuration =
    typeof actualDuration === 'number' && actualDuration > 0
      ? actualDuration
      : trackDurationSeconds;
  const bgmDurationFrames = Math.max(1, Math.round(effectiveDuration * fps));
  const segmentCount = Math.max(1, Math.ceil(totalFrames / bgmDurationFrames));

  const computeVolume = (
    globalFrame: number,
    segmentIndex: number,
    segmentStartFrame: number,
    segDurationFrames: number,
  ): number => {
    // Local frame within this segment
    const localFrame = globalFrame - segmentStartFrame;
    if (localFrame < 0 || localFrame >= segDurationFrames) return 0;

    const isFirst = segmentIndex === 0;
    const isLast = segmentIndex === segmentCount - 1;

    // Fade in (first segment: full BGM_FADE_FRAMES; others: crossfade)
    let fadeInFactor = 1;
    if (isFirst) {
      fadeInFactor = Math.min(1, localFrame / BGM_FADE_FRAMES);
    } else {
      fadeInFactor = Math.min(1, localFrame / BGM_CROSSFADE_FRAMES);
    }

    // Fade out (last segment: full BGM_FADE_FRAMES; others: crossfade)
    let fadeOutFactor = 1;
    const framesLeftInSeg = segDurationFrames - localFrame;
    if (isLast) {
      const globalFramesLeft = totalFrames - globalFrame;
      fadeOutFactor = Math.max(0, Math.min(1, globalFramesLeft / BGM_FADE_FRAMES));
    } else {
      fadeOutFactor = Math.max(0, Math.min(1, framesLeftInSeg / BGM_CROSSFADE_FRAMES));
    }

    const envelope = fadeInFactor * fadeOutFactor;

    // Ducking
    const duckRatio = baseVolume > 0 ? BGM_VOLUME_DUCKED / baseVolume : 0;
    let duckFactor = 1;
    if (vocalRanges.length > 0) {
      for (const range of vocalRanges) {
        const duckStart = range.start - BGM_DUCKING_TRANSITION_FRAMES;
        const duckEnd = range.end + BGM_DUCKING_TRANSITION_FRAMES;

        if (globalFrame < duckStart || globalFrame > duckEnd) continue;

        if (globalFrame >= range.start && globalFrame <= range.end) {
          duckFactor = Math.min(duckFactor, duckRatio);
          break;
        }
        if (globalFrame >= duckStart && globalFrame < range.start) {
          const t = (globalFrame - duckStart) / (range.start - duckStart);
          const factor = 1 - t * (1 - duckRatio);
          duckFactor = Math.min(duckFactor, factor);
          break;
        }
        if (globalFrame > range.end && globalFrame <= duckEnd) {
          const t = (globalFrame - range.end) / (duckEnd - range.end);
          const factor = 1 - (1 - t) * (1 - duckRatio);
          duckFactor = Math.min(duckFactor, factor);
          break;
        }
      }
    }

    return baseVolume * envelope * duckFactor;
  };

  return (
    <>
      {Array.from({ length: segmentCount }).map((_, i) => {
        const from = i * bgmDurationFrames;
        // Last segment may be shorter to fit totalFrames
        const segDuration = i === segmentCount - 1
          ? Math.max(1, totalFrames - from)
          : bgmDurationFrames;

        return (
          <Sequence key={i} from={from} durationInFrames={segDuration}>
            <Audio
              src={trackUrl}
              volume={(f: number): number =>
                computeVolume(from + f, i, from, segDuration)
              }
              startFrom={0}
              endAt={segDuration}
            />
          </Sequence>
        );
      })}
    </>
  );
};

export const FinalVideoRoot: React.FC<{ config: VideoConfig }> = ({ config }) => {
  const {
    shots,
    showChineseSubtitle,
    fps,
    hasIntro,
    hasOutro,
    brandName,
    bgmEnabled,
    bgmVolume,
    bgmDucking,
    bgmTrackId,
    transitionStyle,
    width,
    height,
    subtitleAnimation = 'fade',
    subtitleStyle = 'simple',
    subtitlePosition = 'bottom',
    subtitleHighlightColor = 'gold',
    subtitleLanguage = undefined,
    enableKenBurns = false,
    colorPreset = 'vivid',
    stickers = [],
    showProgressBar = false,
    showBrandWatermark = false,
    ttsVoiceId,
    callToAction,
  } = config;

  const introFrames = hasIntro ? Math.round(2.5 * fps) : 0;
  const outroFrames = hasOutro ? Math.round(2 * fps) : 0;

  const transitionFrames =
    transitionStyle === 'none' || shots.length <= 1 ? 0 : TRANSITION_FRAMES;

  const shotTimings = shots.map((shot, index) => {
    const audioDurationSec = shot.audioDuration > 0 ? shot.audioDuration : 3;
    const durationInFrames = Math.max(24, Math.round(audioDurationSec * fps));

    let from = introFrames;
    for (let i = 0; i < index; i++) {
      const prevAudioDuration = shots[i].audioDuration > 0 ? shots[i].audioDuration : 3;
      const prevDuration = Math.max(24, Math.round(prevAudioDuration * fps));
      from += prevDuration;
    }
    from -= index * transitionFrames;

    return {
      shot,
      index,
      from,
      durationInFrames,
      isFirst: index === 0,
      isLast: index === shots.length - 1,
    };
  });

  const totalShotFrames = shotTimings.length > 0
    ? shotTimings[shotTimings.length - 1].from +
      shotTimings[shotTimings.length - 1].durationInFrames -
      introFrames
    : 0;
  const totalFrames = introFrames + totalShotFrames + outroFrames;

  const bgmTrack = bgmEnabled
    ? (bgmTrackId ? getBgmTrackById(bgmTrackId) : undefined) ?? getDefaultBgmTrack()
    : null;

  const vocalRanges = bgmDucking
    ? shotTimings
        .filter(({ shot }) => shot.audioUrl)
        .map(({ from, durationInFrames }) => ({
          start: from,
          end: from + durationInFrames,
        }))
    : [];

  const baseVolume = bgmVolume > 0 ? bgmVolume : BGM_VOLUME_DEFAULT;

  return (
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      {hasIntro && (
        <Sequence from={0} durationInFrames={introFrames}>
          <IntroScene durationInFrames={introFrames} brandName={brandName} />
        </Sequence>
      )}

      {shotTimings.map(({ shot, index, from, durationInFrames, isFirst, isLast }) => (
        <Sequence key={index} from={from} durationInFrames={durationInFrames}>
          <ShotItem
            videoUrl={shot.videoUrl}
            audioUrl={shot.audioUrl}
            subtitle={shot.subtitle}
            subtitleChinese={shot.subtitleChinese}
            durationInFrames={durationInFrames}
            showChineseSubtitle={showChineseSubtitle}
            width={width}
            height={height}
            transitionStyle={transitionStyle}
            transitionFrames={transitionFrames}
            isFirst={isFirst}
            isLast={isLast}
            subtitleAnimation={subtitleAnimation}
            subtitleStyle={subtitleStyle}
            subtitlePosition={subtitlePosition}
            subtitleHighlightColor={subtitleHighlightColor}
            subtitleLanguage={subtitleLanguage}
            enableKenBurns={enableKenBurns}
            colorPreset={colorPreset}
            stickers={stickers}
            shotStickers={shot.stickers ?? []}
            highlights={shot.highlights}
            ttsVoiceId={ttsVoiceId}
          />
        </Sequence>
      ))}

      {hasOutro && (
        <Sequence from={introFrames + totalShotFrames} durationInFrames={outroFrames}>
          <OutroScene durationInFrames={outroFrames} brandName={brandName} />
        </Sequence>
      )}

      {showProgressBar && <ProgressBar totalFrames={totalFrames} />}
      {showBrandWatermark && brandName && (
        <BrandWatermark brandName={brandName} totalFrames={totalFrames} />
      )}

      {bgmTrack && (
        <AudioErrorBoundary>
          <BgmLoop
            trackUrl={bgmTrack.url}
            trackDurationSeconds={bgmTrack.duration}
            totalFrames={totalFrames}
            fps={fps}
            baseVolume={baseVolume}
            vocalRanges={vocalRanges}
          />
        </AudioErrorBoundary>
      )}

      {callToAction && callToAction.length > 0 && (
        <CtaOverlay text={callToAction} totalFrames={totalFrames} fps={fps} />
      )}
    </AbsoluteFill>
  );
};

export function getTotalFrames(config: VideoConfig): number {
  const { shots, fps, hasIntro, hasOutro, transitionStyle } = config;
  const introFrames = hasIntro ? Math.round(2.5 * fps) : 0;
  const outroFrames = hasOutro ? Math.round(2 * fps) : 0;

  const transitionFrames =
    (transitionStyle === 'none' || !transitionStyle || shots.length <= 1)
      ? 0
      : TRANSITION_FRAMES;

  const shotFrames = shots.reduce((total, shot) => {
    const audioDurationSec = shot.audioDuration > 0 ? shot.audioDuration : 3;
    return total + Math.max(24, Math.round(audioDurationSec * fps));
  }, 0);

  const totalShotFrames = shotFrames - (shots.length - 1) * transitionFrames;

  const total = introFrames + Math.max(0, totalShotFrames) + outroFrames;
  return Math.max(25, total);
}
