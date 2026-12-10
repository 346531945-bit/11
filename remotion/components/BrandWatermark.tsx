import React from 'react';
import { AbsoluteFill, useCurrentFrame, interpolate } from 'remotion';

interface BrandWatermarkProps {
  brandName: string;
  totalFrames: number;
}

const BrandWatermark: React.FC<BrandWatermarkProps> = ({ brandName, totalFrames }) => {
  const frame = useCurrentFrame();

  const fadeIn = interpolate(frame, [0, 15], [0, 0.25], {
    extrapolateRight: 'clamp',
  });
  const fadeOut = interpolate(frame, [totalFrames - 15, totalFrames], [0.25, 0], {
    extrapolateLeft: 'clamp',
  });
  const opacity = Math.min(fadeIn, fadeOut);

  if (!brandName) return null;

  return (
    <AbsoluteFill
      style={{
        justifyContent: 'flex-end',
        alignItems: 'flex-end',
        paddingRight: 24,
        paddingBottom: 24,
        pointerEvents: 'none',
        opacity,
      }}
    >
      <div
        style={{
          color: 'white',
          fontSize: 14,
          fontWeight: 600,
          fontFamily: "'Inter', 'PingFang SC', sans-serif",
          letterSpacing: 0.5,
          textShadow: '0 1px 4px rgba(0,0,0,0.6)',
        }}
      >
        {brandName}
      </div>
    </AbsoluteFill>
  );
};

export default BrandWatermark;
