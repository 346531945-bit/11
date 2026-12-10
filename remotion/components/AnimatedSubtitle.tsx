import React from 'react';
import {
  AbsoluteFill,
  useCurrentFrame,
  interpolate,
  spring,
} from 'remotion';
import type {
  SubtitleAnimation,
  SubtitlePosition,
  SubtitleHighlightColor,
  SubtitleLanguage,
} from '../types';

interface SubtitleProps {
  text: string;
  durationInFrames: number;
  chineseText?: string;
  animation?: SubtitleAnimation;
  highlights?: string[];
  position?: SubtitlePosition;
  highlightColor?: SubtitleHighlightColor;
  language?: SubtitleLanguage;
  style?: 'simple' | 'darkbg';
}

const HIGHLIGHT_COLOR_MAP: Record<SubtitleHighlightColor, { color: string; shadow: string; extra?: React.CSSProperties }> = {
  gold: {
    color: '#FFD700',
    shadow: '0 0 6px rgba(255, 215, 0, 0.8), 0 2px 8px rgba(0,0,0,0.9)',
  },
  red: {
    color: '#EF4444',
    shadow: '0 0 6px rgba(239, 68, 68, 0.8), 0 2px 8px rgba(0,0,0,0.9)',
  },
  white: {
    color: '#FFFFFF',
    shadow: '0 2px 8px rgba(0,0,0,0.9)',
    extra: { fontWeight: 900, WebkitTextStroke: '2px #000000' },
  },
  yellow: {
    color: '#FACC15',
    shadow: '0 0 6px rgba(250, 204, 21, 0.8), 0 2px 8px rgba(0,0,0,0.9)',
  },
};

function highlightWords(
  text: string,
  highlights: string[],
  color: SubtitleHighlightColor,
): React.ReactNode[] {
  if (highlights.length === 0) return [text];

  const colorCfg = HIGHLIGHT_COLOR_MAP[color] ?? HIGHLIGHT_COLOR_MAP.gold;
  let remaining = text;
  const parts: React.ReactNode[] = [];
  let key = 0;

  while (remaining.length > 0) {
    let earliestIndex = -1;
    let earliestWord = '';

    for (const word of highlights) {
      if (!word) continue;
      const idx = remaining.indexOf(word);
      if (idx !== -1 && (earliestIndex === -1 || idx < earliestIndex)) {
        earliestIndex = idx;
        earliestWord = word;
      }
    }

    if (earliestIndex === -1) {
      parts.push(remaining);
      break;
    }

    if (earliestIndex > 0) {
      parts.push(remaining.slice(0, earliestIndex));
    }
    parts.push(
      <span
        key={key++}
        style={{
          color: colorCfg.color,
          fontWeight: 800,
          textShadow: colorCfg.shadow,
          ...colorCfg.extra,
        }}
      >
        {earliestWord}
      </span>,
    );
    remaining = remaining.slice(earliestIndex + earliestWord.length);
  }

  return parts;
}

function getTypewriterText(
  fullText: string,
  frame: number,
  startFrame: number,
  charsPerFrame: number,
): string {
  const elapsed = Math.max(0, frame - startFrame);
  const charCount = Math.min(Math.floor(elapsed * charsPerFrame), fullText.length);
  return fullText.slice(0, charCount);
}

function getFontFamily(language: SubtitleLanguage | undefined): string {
  if (language === 'vn') {
    return "'Be Vietnam Pro', 'Inter', 'PingFang SC', sans-serif";
  }
  return "'PingFang SC', 'Microsoft YaHei', 'Noto Sans SC', sans-serif";
}

function getPositionStyle(position: SubtitlePosition): React.CSSProperties {
  switch (position) {
    case 'top':
      return { justifyContent: 'flex-start', paddingTop: '8%', paddingBottom: 0 };
    case 'middle':
      return { justifyContent: 'center', paddingTop: '10%', paddingBottom: 0 };
    case 'bottom':
    default:
      return { justifyContent: 'flex-end', paddingBottom: 105, paddingTop: 0 };
  }
}

const WaveText: React.FC<{
  text: string;
  highlights: string[];
  highlightColor: SubtitleHighlightColor;
  durationInFrames: number;
  fadeOutStart: number;
}> = ({ text, highlights, highlightColor, durationInFrames, fadeOutStart }) => {
  const frame = useCurrentFrame();
  const chars = Array.from(text);

  // Build per-character segments preserving highlight spans
  const segments: React.ReactNode[] = [];
  let remaining = text;
  let charOffset = 0;

  // Helper: split a plain string into per-char spring spans
  const renderPlainChars = (str: string, offset: number): React.ReactNode[] => {
    return Array.from(str).map((ch, i) => {
      const charIndex = offset + i;
      const charStart = charIndex * 2;
      const springVal = spring({
        frame: frame - charStart,
        fps: 25,
        config: { damping: 12, mass: 0.4, stiffness: 160 },
        durationInFrames: 18,
      });
      const scale = 0 + 1 * springVal;
      const opacity = springVal;
      return (
        <span
          key={`c-${offset}-${i}`}
          style={{
            display: 'inline-block',
            transform: `scale(${scale})`,
            opacity,
            whiteSpace: 'pre',
          }}
        >
          {ch}
        </span>
      );
    });
  };

  // Helper: split a highlighted string into per-char spring spans
  const renderHighlightChars = (str: string, offset: number): React.ReactNode[] => {
    const colorCfg = HIGHLIGHT_COLOR_MAP[highlightColor] ?? HIGHLIGHT_COLOR_MAP.gold;
    return Array.from(str).map((ch, i) => {
      const charIndex = offset + i;
      const charStart = charIndex * 2;
      const springVal = spring({
        frame: frame - charStart,
        fps: 25,
        config: { damping: 12, mass: 0.4, stiffness: 160 },
        durationInFrames: 18,
      });
      const scale = 0 + 1 * springVal;
      const opacity = springVal;
      return (
        <span
          key={`h-${offset}-${i}`}
          style={{
            display: 'inline-block',
            transform: `scale(${scale})`,
            opacity,
            color: colorCfg.color,
            fontWeight: 800,
            textShadow: colorCfg.shadow,
            whiteSpace: 'pre',
            ...colorCfg.extra,
          }}
        >
          {ch}
        </span>
      );
    });
  };

  if (highlights.length === 0) {
    segments.push(...renderPlainChars(text, 0));
  } else {
    while (remaining.length > 0) {
      let earliestIndex = -1;
      let earliestWord = '';

      for (const word of highlights) {
        if (!word) continue;
        const idx = remaining.indexOf(word);
        if (idx !== -1 && (earliestIndex === -1 || idx < earliestIndex)) {
          earliestIndex = idx;
          earliestWord = word;
        }
      }

      if (earliestIndex === -1) {
        segments.push(...renderPlainChars(remaining, charOffset));
        break;
      }

      if (earliestIndex > 0) {
        const plainPart = remaining.slice(0, earliestIndex);
        segments.push(...renderPlainChars(plainPart, charOffset));
        charOffset += plainPart.length;
      }

      segments.push(...renderHighlightChars(earliestWord, charOffset));
      charOffset += earliestWord.length;
      remaining = remaining.slice(earliestIndex + earliestWord.length);
    }
  }

  const fadeOutProgress =
    frame >= fadeOutStart
      ? Math.max(0, 1 - (frame - fadeOutStart) / 6)
      : 1;

  return <span style={{ opacity: fadeOutProgress }}>{segments}</span>;
};

const SlideUpText: React.FC<{
  text: string;
  highlights: string[];
  highlightColor: SubtitleHighlightColor;
  durationInFrames: number;
  fadeOutStart: number;
}> = ({ text, highlights, highlightColor, durationInFrames, fadeOutStart }) => {
  const frame = useCurrentFrame();

  const renderCharsWithHighlights = (
    str: string,
    isHighlight: boolean,
    offset: number,
  ): React.ReactNode[] => {
    const colorCfg = HIGHLIGHT_COLOR_MAP[highlightColor] ?? HIGHLIGHT_COLOR_MAP.gold;
    return Array.from(str).map((ch, i) => {
      const charIndex = offset + i;
      const charStart = charIndex * 2;
      const localFrame = frame - charStart;
      const progress = Math.max(0, Math.min(1, localFrame / 10));
      const eased = 1 - Math.pow(1 - progress, 3);
      const translateY = 20 * (1 - eased);
      const opacity = eased;
      return (
        <span
          key={`s-${offset}-${i}`}
          style={{
            display: 'inline-block',
            transform: `translateY(${translateY}px)`,
            opacity,
            whiteSpace: 'pre',
            ...(isHighlight
              ? {
                  color: colorCfg.color,
                  fontWeight: 800,
                  textShadow: colorCfg.shadow,
                  ...colorCfg.extra,
                }
              : {}),
          }}
        >
          {ch}
        </span>
      );
    });
  };

  const segments: React.ReactNode[] = [];

  if (highlights.length === 0) {
    segments.push(...renderCharsWithHighlights(text, false, 0));
  } else {
    let remaining = text;
    let charOffset = 0;

    while (remaining.length > 0) {
      let earliestIndex = -1;
      let earliestWord = '';

      for (const word of highlights) {
        if (!word) continue;
        const idx = remaining.indexOf(word);
        if (idx !== -1 && (earliestIndex === -1 || idx < earliestIndex)) {
          earliestIndex = idx;
          earliestWord = word;
        }
      }

      if (earliestIndex === -1) {
        segments.push(...renderCharsWithHighlights(remaining, false, charOffset));
        break;
      }

      if (earliestIndex > 0) {
        const plainPart = remaining.slice(0, earliestIndex);
        segments.push(...renderCharsWithHighlights(plainPart, false, charOffset));
        charOffset += plainPart.length;
      }

      segments.push(...renderCharsWithHighlights(earliestWord, true, charOffset));
      charOffset += earliestWord.length;
      remaining = remaining.slice(earliestIndex + earliestWord.length);
    }
  }

  const fadeOutProgress =
    frame >= fadeOutStart
      ? Math.max(0, 1 - (frame - fadeOutStart) / 6)
      : 1;

  return <span style={{ opacity: fadeOutProgress }}>{segments}</span>;
};

const Subtitle: React.FC<SubtitleProps> = ({
  text,
  durationInFrames,
  chineseText,
  animation = 'fade',
  highlights = [],
  position = 'bottom',
  highlightColor = 'gold',
  language,
  style = 'simple',
}) => {
  const frame = useCurrentFrame();

  const fontFamily = getFontFamily(language);
  const posStyle = getPositionStyle(position);

  let opacity = 1;
  let scale = 1;
  let translateY = 0;
  const fadeOutStart = durationInFrames - 6;

  if (animation === 'fade') {
    const fadeIn = interpolate(frame, [0, 6], [0, 1], { extrapolateRight: 'clamp' });
    const fadeOut = interpolate(
      frame,
      [fadeOutStart, durationInFrames],
      [1, 0],
      { extrapolateLeft: 'clamp' },
    );
    opacity = Math.min(fadeIn, fadeOut);
  } else if (animation === 'pop') {
    const springVal = spring({
      frame,
      fps: 25,
      config: { damping: 14, mass: 0.5, stiffness: 120 },
      durationInFrames: 20,
    });
    const popScale = 0.8 + 0.2 * springVal;
    const fadeOut = interpolate(
      frame,
      [fadeOutStart, durationInFrames],
      [1, 0],
      { extrapolateLeft: 'clamp' },
    );
    opacity = Math.min(springVal > 0.01 ? 1 : 0, fadeOut);
    scale = popScale;
  } else if (animation === 'typewriter') {
    const fadeOut = interpolate(
      frame,
      [fadeOutStart, durationInFrames],
      [1, 0],
      { extrapolateLeft: 'clamp' },
    );
    opacity = fadeOut;
    translateY = 0;
  }
  // wave and slide-up handle their own animation inside the text rendering

  const totalChars = text.length + (chineseText?.length ?? 0);
  const typewriterDuration = Math.min(20, Math.max(8, Math.floor(totalChars * 0.8)));
  const charsPerFrame = totalChars / typewriterDuration;

  const displayText =
    animation === 'typewriter' ? getTypewriterText(text, frame, 0, charsPerFrame) : text;
  const displayChinese =
    animation === 'typewriter' && chineseText
      ? getTypewriterText(chineseText, frame, Math.floor(typewriterDuration * 0.3), charsPerFrame)
      : chineseText;

  const renderMainLine = (): React.ReactNode => {
    if (animation === 'wave') {
      return (
        <WaveText
          text={text}
          highlights={highlights}
          highlightColor={highlightColor}
          durationInFrames={durationInFrames}
          fadeOutStart={fadeOutStart}
        />
      );
    }
    if (animation === 'slide-up') {
      return (
        <SlideUpText
          text={text}
          highlights={highlights}
          highlightColor={highlightColor}
          durationInFrames={durationInFrames}
          fadeOutStart={fadeOutStart}
        />
      );
    }
    return highlightWords(displayText, highlights, highlightColor);
  };

  const renderChineseLine = (): React.ReactNode | null => {
    if (!displayChinese) return null;
    if (animation === 'wave') {
      return (
        <WaveText
          text={chineseText!}
          highlights={highlights}
          highlightColor={highlightColor}
          durationInFrames={durationInFrames}
          fadeOutStart={fadeOutStart}
        />
      );
    }
    if (animation === 'slide-up') {
      return (
        <SlideUpText
          text={chineseText!}
          highlights={highlights}
          highlightColor={highlightColor}
          durationInFrames={durationInFrames}
          fadeOutStart={fadeOutStart}
        />
      );
    }
    return highlightWords(displayChinese, highlights, highlightColor);
  };

  // For wave/slide-up, outer wrapper has full opacity (per-char handles it)
  const wrapperOpacity =
    animation === 'wave' || animation === 'slide-up' ? 1 : opacity;

  return (
    <AbsoluteFill
      style={{
        ...posStyle,
        alignItems: 'center',
        opacity: wrapperOpacity,
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          transform: `scale(${scale}) translateY(${translateY}px)`,
          maxWidth: '90%',
          margin: '0 auto',
          textAlign: 'center',
          color: 'white',
          fontFamily,
          fontWeight: 700,
          fontSize: 36,
          lineHeight: 1.4,
          letterSpacing: 0.5,
          WebkitTextStroke: style === 'darkbg' ? '0px' : '2px #000000',
          paintOrder: 'stroke fill',
          textShadow: style === 'darkbg' ? 'none' : '0 3px 10px rgba(0,0,0,0.6)',
          backgroundColor: style === 'darkbg' ? 'rgba(0,0,0,0.55)' : 'transparent',
          paddingLeft: style === 'darkbg' ? 16 : 0,
          paddingRight: style === 'darkbg' ? 16 : 0,
          paddingTop: style === 'darkbg' ? 8 : 0,
          paddingBottom: style === 'darkbg' ? 8 : 0,
          borderRadius: style === 'darkbg' ? 8 : 0,
        }}
      >
        <div>{renderMainLine()}</div>
        {displayChinese ? (
          <div style={{ marginTop: 8, fontSize: 28, fontWeight: 600, opacity: 0.95 }}>
            {renderChineseLine()}
          </div>
        ) : null}
      </div>
    </AbsoluteFill>
  );
};

export default Subtitle;
