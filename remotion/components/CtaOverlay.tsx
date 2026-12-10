import React from 'react';
import {
  AbsoluteFill,
  useCurrentFrame,
  spring,
  interpolate,
} from 'remotion';

interface CtaOverlayProps {
  text: string;
  totalFrames: number;
  fps: number;
}

const CtaOverlay: React.FC<CtaOverlayProps> = ({ text, totalFrames, fps }) => {
  const frame = useCurrentFrame();

  // 最后 3 秒入场
  const ctaDurationSeconds = 3;
  const ctaDurationFrames = ctaDurationSeconds * fps;
  const startFrame = totalFrames - ctaDurationFrames;

  if (frame < startFrame) return null;

  const localFrame = frame - startFrame;

  // spring 弹性缩放入场
  const scaleSpring = spring({
    frame: localFrame,
    fps,
    config: { damping: 12, mass: 0.6, stiffness: 120 },
    durationInFrames: 24,
  });
  const scale = 0.6 + 0.4 * scaleSpring;
  const opacity = interpolate(
    localFrame,
    [0, 12, ctaDurationFrames - 8, ctaDurationFrames],
    [0, 1, 1, 0],
    { extrapolateLeft: 'clamp', extrapolateRight: 'clamp' },
  );

  return (
    <AbsoluteFill
      style={{
        justifyContent: 'flex-end',
        alignItems: 'center',
        paddingBottom: 180,
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 12,
          transform: `scale(${scale})`,
          opacity,
        }}
      >
        {/* 胶囊徽章 */}
        <div
          style={{
            backgroundColor: '#000000',
            color: '#FFFFFF',
            padding: '16px 36px',
            borderRadius: 999,
            fontSize: 36,
            fontWeight: 800,
            fontFamily: "'Inter', 'Be Vietnam Pro', 'PingFang SC', sans-serif",
            letterSpacing: -0.5,
            boxShadow: '0 8px 32px rgba(0, 0, 0, 0.5)',
            border: '3px solid rgba(255, 255, 255, 0.2)',
            whiteSpace: 'nowrap',
          }}
        >
          {text}
        </div>
        {/* 下方小字引导 */}
        <div
          style={{
            color: 'rgba(255, 255, 255, 0.85)',
            fontSize: 22,
            fontWeight: 500,
            fontFamily: "'Inter', 'Be Vietnam Pro', 'PingFang SC', sans-serif",
            textShadow: '0 2px 8px rgba(0, 0, 0, 0.8)',
          }}
        >
          Nhấn vào liên hệ bên dưới ↓
        </div>
      </div>
    </AbsoluteFill>
  );
};

export default CtaOverlay;
