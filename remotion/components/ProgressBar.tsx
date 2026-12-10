import React from 'react';
import {
  AbsoluteFill,
  useCurrentFrame,
  interpolate,
} from 'remotion';

interface ProgressBarProps {
  totalFrames: number;
  color?: string;
  height?: number;
}

const ProgressBar: React.FC<ProgressBarProps> = ({
  totalFrames,
  color = 'rgba(255,255,255,0.8)',
  height = 3,
}) => {
  const frame = useCurrentFrame();
  const progress = interpolate(frame, [0, totalFrames], [0, 1], {
    extrapolateRight: 'clamp',
  });

  return (
    <AbsoluteFill
      style={{
        justifyContent: 'flex-end',
        pointerEvents: 'none',
      }}
    >
      <div
        style={{
          width: '100%',
          height: 20,
          position: 'relative',
          background: 'rgba(0,0,0,0.2)',
        }}
      >
        <div
          style={{
            position: 'absolute',
            bottom: 8,
            left: 0,
            height,
            width: `${progress * 100}%`,
            background: color,
            borderRadius: 0,
            boxShadow: '0 0 6px rgba(255,255,255,0.3)',
          }}
        />
      </div>
    </AbsoluteFill>
  );
};

export default ProgressBar;
