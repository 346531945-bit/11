import React from 'react';
import {
  AbsoluteFill,
  useCurrentFrame,
  interpolate,
  spring,
  Easing,
} from 'remotion';
import type { StickerConfig } from '../types';

const POSITION_STYLES: Record<string, React.CSSProperties> = {
  'top-left': { top: 40, left: 30, justifyContent: 'flex-start', alignItems: 'flex-start' },
  'top-right': { top: 40, right: 30, justifyContent: 'flex-start', alignItems: 'flex-end' },
  'bottom-left': { bottom: 160, left: 30, justifyContent: 'flex-end', alignItems: 'flex-start' },
  'bottom-right': { bottom: 160, right: 30, justifyContent: 'flex-end', alignItems: 'flex-end' },
  center: { top: '50%', left: '50%', transform: 'translate(-50%, -50%)', justifyContent: 'center', alignItems: 'center' },
};

const PriceSticker: React.FC<{ text: string; opacity: number; scale: number }> = ({
  text,
  opacity,
  scale,
}) => (
  <div
    style={{
      transform: `scale(${scale})`,
      opacity,
      backgroundColor: '#EF4444',
      color: 'white',
      padding: '10px 20px',
      borderRadius: 999,
      fontSize: 28,
      fontWeight: 800,
      fontFamily: "'Inter', 'PingFang SC', sans-serif",
      letterSpacing: -0.5,
      boxShadow: '0 4px 20px rgba(239, 68, 68, 0.5)',
      border: '3px solid rgba(255,255,255,0.3)',
    }}
  >
    {text}
  </div>
);

const BadgeSticker: React.FC<{ text: string; opacity: number; scale: number }> = ({
  text,
  opacity,
  scale,
}) => (
  <div
    style={{
      transform: `scale(${scale}) rotate(-8deg)`,
      opacity,
      background: 'linear-gradient(135deg, #F59E0B, #EF4444)',
      color: 'white',
      padding: '8px 18px',
      borderRadius: 8,
      fontSize: 24,
      fontWeight: 700,
      fontFamily: "'Inter', 'PingFang SC', sans-serif",
      boxShadow: '0 4px 15px rgba(245, 158, 11, 0.5)',
    }}
  >
    {text}
  </div>
);

const BubbleSticker: React.FC<{ text: string; opacity: number; scale: number }> = ({
  text,
  opacity,
  scale,
}) => (
  <div
    style={{
      transform: `scale(${scale})`,
      opacity,
      backgroundColor: 'rgba(255,255,255,0.95)',
      color: '#111827',
      padding: '14px 20px',
      borderRadius: 18,
      fontSize: 22,
      fontWeight: 600,
      fontFamily: "'Inter', 'PingFang SC', sans-serif",
      lineHeight: 1.4,
      maxWidth: 280,
      boxShadow: '0 6px 24px rgba(0,0,0,0.15)',
      position: 'relative',
    }}
  >
    {text}
    <div
      style={{
        position: 'absolute',
        bottom: -12,
        left: 30,
        width: 0,
        height: 0,
        borderLeft: '12px solid transparent',
        borderRight: '12px solid transparent',
        borderTop: '14px solid rgba(255,255,255,0.95)',
      }}
    />
  </div>
);

// 1. ArrowSticker
const ArrowSticker: React.FC<{
  text: string;
  opacity: number;
  scale: number;
  color: string;
  direction: 'up' | 'down' | 'left' | 'right';
}> = ({ opacity, scale, color, direction }) => {
  const frame = useCurrentFrame();
  const breath = 1 + Math.sin(frame * 0.08) * 0.08;

  const rotations: Record<string, number> = {
    up: -90,
    down: 90,
    left: 180,
    right: 0,
  };
  const rotation = rotations[direction] ?? 0;

  return (
    <div
      style={{
        transform: `scale(${scale * breath}) rotate(${rotation}deg)`,
        opacity,
        width: 64,
        height: 64,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        filter: `drop-shadow(0 4px 12px ${color}80)`,
      }}
    >
      <svg viewBox="0 0 64 64" width="64" height="64">
        <path
          d="M8 28 L36 28 L36 12 L60 32 L36 52 L36 36 L8 36 Z"
          fill={color}
        />
      </svg>
    </div>
  );
};

// 2. HighlightCircleSticker
const HighlightCircleSticker: React.FC<{
  opacity: number;
  scale: number;
  color: string;
  size: number;
}> = ({ opacity, scale, color, size }) => {
  const frame = useCurrentFrame();
  const breath = 1 + Math.sin(frame * 0.06) * 0.04;
  const dashOffset = -frame * 1.5;

  return (
    <div
      style={{
        transform: `scale(${scale * breath})`,
        opacity,
        width: size,
        height: size * 0.8,
        borderRadius: '50%',
        border: `4px dashed ${color}`,
        boxShadow: `0 0 20px ${color}60, inset 0 0 20px ${color}30`,
        strokeDashoffset: dashOffset,
      }}
    >
      <svg
        width="100%"
        height="100%"
        viewBox="0 0 200 160"
        style={{ position: 'absolute', top: 0, left: 0 }}
      >
        <ellipse
          cx="100"
          cy="80"
          rx="96"
          ry="76"
          fill="none"
          stroke={color}
          strokeWidth="4"
          strokeDasharray="12 8"
          strokeDashoffset={dashOffset}
        />
      </svg>
    </div>
  );
};

// 3. CountdownNumberSticker
const CountdownNumberSticker: React.FC<{
  text: string;
  opacity: number;
  scale: number;
  color: string;
  fromNumber: number;
  toNumber: number;
}> = ({ text, opacity, scale, color, fromNumber, toNumber }) => {
  const frame = useCurrentFrame();
  const animDuration = 30;
  const progress = Math.max(0, Math.min(1, frame / animDuration));
  const eased = 1 - Math.pow(1 - progress, 3);
  const currentNumber = fromNumber + (toNumber - fromNumber) * eased;

  const formatNumber = (n: number): string => {
    if (Math.abs(n) >= 1000000) return `${(n / 1000000).toFixed(1)}M`;
    if (Math.abs(n) >= 1000) return `${(n / 1000).toFixed(0)}K`;
    return Math.round(n).toString();
  };

  return (
    <div
      style={{
        transform: `scale(${scale})`,
        opacity,
        color,
        fontSize: 64,
        fontWeight: 800,
        fontFamily: "'JetBrains Mono', 'Inter', monospace",
        textShadow: `0 4px 20px ${color}60, 0 2px 8px rgba(0,0,0,0.5)`,
        letterSpacing: -1,
        lineHeight: 1,
      }}
    >
      {text || formatNumber(currentNumber)}
    </div>
  );
};

// 4. IconCheckSticker
const IconCheckSticker: React.FC<{
  opacity: number;
  scale: number;
}> = ({ opacity, scale }) => {
  const frame = useCurrentFrame();
  const drawDuration = 20;
  const drawProgress = Math.max(0, Math.min(1, frame / drawDuration));
  const dashOffset = 100 * (1 - drawProgress);

  return (
    <div
      style={{
        transform: `scale(${scale})`,
        opacity,
        width: 80,
        height: 80,
        borderRadius: '50%',
        backgroundColor: '#10B981',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: '0 4px 20px rgba(16, 185, 129, 0.5)',
      }}
    >
      <svg viewBox="0 0 48 48" width="48" height="48">
        <path
          d="M10 24 L20 34 L38 14"
          fill="none"
          stroke="white"
          strokeWidth="5"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray="100"
          strokeDashoffset={dashOffset}
        />
      </svg>
    </div>
  );
};

// 5. IconStarSticker
const IconStarSticker: React.FC<{
  opacity: number;
  scale: number;
  color: string;
}> = ({ opacity, scale, color }) => {
  const frame = useCurrentFrame();
  const rotateSpring = spring({
    frame,
    fps: 25,
    config: { damping: 10, mass: 0.5, stiffness: 120 },
    durationInFrames: 25,
  });
  const rotation = rotateSpring * 360 - 30;
  const twinkle = 0.85 + Math.sin(frame * 0.12) * 0.15;
  const glowSize = 8 + Math.sin(frame * 0.1) * 4;

  return (
    <div
      style={{
        transform: `scale(${scale}) rotate(${rotation}deg)`,
        opacity: opacity * twinkle,
        width: 64,
        height: 64,
        filter: `drop-shadow(0 0 ${glowSize}px ${color})`,
      }}
    >
      <svg viewBox="0 0 24 24" width="64" height="64">
        <path
          d="M12 2 L14.09 8.26 L21 9.27 L16 14.14 L17.18 21.02 L12 17.77 L6.82 21.02 L8 14.14 L3 9.27 L9.91 8.26 Z"
          fill={color}
        />
      </svg>
    </div>
  );
};

// 6. IconFireSticker
const IconFireSticker: React.FC<{
  opacity: number;
  scale: number;
}> = ({ opacity, scale }) => {
  const frame = useCurrentFrame();
  // Rise-up spring animation
  const riseSpring = spring({
    frame,
    fps: 25,
    config: { damping: 12, mass: 0.5, stiffness: 140 },
    durationInFrames: 22,
  });
  const riseOffset = (1 - riseSpring) * 30;
  const sway = Math.sin(frame * 0.15) * 3;

  return (
    <div
      style={{
        transform: `scale(${scale}) translateY(${riseOffset}px) rotate(${sway}deg)`,
        opacity,
        width: 64,
        height: 72,
        filter: 'drop-shadow(0 4px 12px rgba(255, 100, 0, 0.6))',
      }}
    >
      <svg viewBox="0 0 64 72" width="64" height="72">
        <defs>
          <linearGradient id="fireGrad" x1="0%" y1="100%" x2="0%" y2="0%">
            <stop offset="0%" stopColor="#EF4444" />
            <stop offset="50%" stopColor="#F97316" />
            <stop offset="100%" stopColor="#FACC15" />
          </linearGradient>
        </defs>
        <path
          d="M32 4 C32 4 12 28 12 48 C12 59 21 68 32 68 C43 68 52 59 52 48 C52 34 40 30 40 20 C40 20 36 28 32 28 C32 28 36 16 32 4 Z"
          fill="url(#fireGrad)"
        />
        <path
          d="M32 24 C32 24 22 38 22 48 C22 54 27 58 32 58 C37 58 42 54 42 48 C42 42 36 38 36 32 C36 32 34 38 32 38 C32 38 34 30 32 24 Z"
          fill="#FDE68A"
          opacity="0.8"
        />
      </svg>
    </div>
  );
};

// 7. ProgressPercentSticker
const ProgressPercentSticker: React.FC<{
  text: string;
  opacity: number;
  scale: number;
  color: string;
  progress: number;
}> = ({ text, opacity, scale, color, progress }) => {
  const frame = useCurrentFrame();
  const animDuration = 25;
  const animProgress = Math.max(0, Math.min(1, frame / animDuration));
  const eased = 1 - Math.pow(1 - animProgress, 2);
  const currentProgress = progress * eased;

  const barWidth = 280;
  const filledWidth = barWidth * currentProgress;

  return (
    <div
      style={{
        transform: `scale(${scale})`,
        opacity,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 8,
      }}
    >
      <div
        style={{
          width: barWidth,
          height: 16,
          backgroundColor: 'rgba(255,255,255,0.3)',
          borderRadius: 8,
          overflow: 'hidden',
          boxShadow: '0 2px 8px rgba(0,0,0,0.3)',
          border: '2px solid rgba(255,255,255,0.5)',
        }}
      >
        <div
          style={{
            width: filledWidth,
            height: '100%',
            backgroundColor: color,
            borderRadius: 6,
            boxShadow: `0 0 10px ${color}80`,
            transition: 'width 0.1s linear',
          }}
        />
      </div>
      <div
        style={{
          color: 'white',
          fontSize: 24,
          fontWeight: 700,
          fontFamily: "'JetBrains Mono', 'Inter', monospace",
          textShadow: '0 2px 8px rgba(0,0,0,0.6)',
          letterSpacing: 0.5,
        }}
      >
        {text || `${Math.round(currentProgress * 100)}%`}
      </div>
    </div>
  );
};

interface SingleStickerProps {
  sticker: StickerConfig;
  shotDuration: number;
  index: number;
}

const SingleSticker: React.FC<SingleStickerProps> = ({ sticker, shotDuration, index }) => {
  const frame = useCurrentFrame();

  const startFrame = sticker.startFrame ?? 5 + index * 6;
  const durationFrames = sticker.durationFrames ?? Math.max(30, shotDuration - 20);
  const endFrame = Math.min(shotDuration, startFrame + durationFrames);

  const springVal = spring({
    frame: frame - startFrame,
    fps: 25,
    config: { damping: 12, mass: 0.6, stiffness: 100 },
    durationInFrames: 20,
  });

  const appearScale = 0.7 + 0.3 * springVal;
  const appearOpacity = springVal;

  const fadeOutProgress =
    frame > endFrame - 8
      ? Math.max(0, (endFrame - frame) / 8)
      : 1;

  const breathPhase = Math.sin((frame - startFrame) * 0.08) * 0.5 + 0.5;
  const breathScale = 1 + breathPhase * 0.05;

  const isActive = frame >= startFrame && frame < endFrame;
  if (!isActive) return null;

  const opacity = appearOpacity * fadeOutProgress;
  const scale = appearScale * breathScale;
  const defaultColor = sticker.color ?? '#EF4444';

  const posStyle = POSITION_STYLES[sticker.position] ?? POSITION_STYLES['top-right'];

  // Read extended fields with any cast
  const st = sticker as StickerConfig & {
    direction?: string;
    size?: number;
    fromNumber?: number;
    toNumber?: number;
    progress?: number;
  };

  const renderSticker = (): React.ReactNode => {
    switch (sticker.type) {
      case 'price':
        return <PriceSticker text={sticker.text} opacity={opacity} scale={scale} />;
      case 'badge':
        return <BadgeSticker text={sticker.text} opacity={opacity} scale={scale} />;
      case 'bubble':
        return <BubbleSticker text={sticker.text} opacity={opacity} scale={scale} />;
      case 'arrow':
        return (
          <ArrowSticker
            text={sticker.text}
            opacity={opacity}
            scale={scale}
            color={defaultColor}
            direction={(st.direction ?? 'right') as 'up' | 'down' | 'left' | 'right'}
          />
        );
      case 'highlight-circle':
        return (
          <HighlightCircleSticker
            opacity={opacity}
            scale={scale}
            color={defaultColor}
            size={st.size ?? 200}
          />
        );
      case 'countdown-number':
        return (
          <CountdownNumberSticker
            text={sticker.text}
            opacity={opacity}
            scale={scale}
            color={defaultColor}
            fromNumber={st.fromNumber ?? 999}
            toNumber={st.toNumber ?? 99}
          />
        );
      case 'icon-check':
        return <IconCheckSticker opacity={opacity} scale={scale} />;
      case 'icon-star':
        return <IconStarSticker opacity={opacity} scale={scale} color={sticker.color ?? '#FFD700'} />;
      case 'icon-fire':
        return <IconFireSticker opacity={opacity} scale={scale} />;
      case 'progress-percent':
        return (
          <ProgressPercentSticker
            text={sticker.text}
            opacity={opacity}
            scale={scale}
            color={defaultColor}
            progress={st.progress ?? 0.85}
          />
        );
      default:
        return null;
    }
  };

  return (
    <AbsoluteFill
      style={{
        ...posStyle,
        pointerEvents: 'none',
      }}
    >
      {renderSticker()}
    </AbsoluteFill>
  );
};

interface StickerLayerProps {
  stickers: StickerConfig[];
  shotDuration: number;
}

const StickerLayer: React.FC<StickerLayerProps> = ({ stickers, shotDuration }) => {
  if (!stickers || stickers.length === 0) return null;

  return (
    <AbsoluteFill style={{ pointerEvents: 'none' }}>
      {stickers.map((sticker, index) => (
        <SingleSticker
          key={`${sticker.type}-${sticker.text}-${index}`}
          sticker={sticker}
          shotDuration={shotDuration}
          index={index}
        />
      ))}
    </AbsoluteFill>
  );
};

export default StickerLayer;
