import React from 'react';
import {
  AbsoluteFill,
  useCurrentFrame,
  interpolate,
  Easing,
} from 'remotion';

interface KenBurnsProps {
  durationInFrames: number;
  intensity?: number;
  direction?: 'zoom-in' | 'zoom-out' | 'random';
  children: React.ReactNode;
}

const KenBurns: React.FC<KenBurnsProps> = ({
  durationInFrames,
  intensity = 0.08,
  direction = 'zoom-in',
  children,
}) => {
  const frame = useCurrentFrame();
  const progress = frame / Math.max(1, durationInFrames);

  const zoomFrom = direction === 'zoom-out' ? 1 + intensity : 1;
  const zoomTo = direction === 'zoom-out' ? 1 : 1 + intensity;
  const scale = interpolate(progress, [0, 1], [zoomFrom, zoomTo], {
    easing: Easing.inOut(Easing.ease),
  });

  const xShift = interpolate(progress, [0, 1], [-15, 15], {
    easing: Easing.inOut(Easing.ease),
  });
  const yShift = interpolate(progress, [0, 1], [-10, 10], {
    easing: Easing.inOut(Easing.ease),
  });

  return (
    <AbsoluteFill
      style={{
        transform: `scale(${scale}) translate(${xShift}px, ${yShift}px)`,
        transformOrigin: 'center center',
      }}
    >
      {children}
    </AbsoluteFill>
  );
};

export default KenBurns;
