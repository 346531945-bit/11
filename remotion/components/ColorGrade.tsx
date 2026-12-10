import React from 'react';
import { AbsoluteFill } from 'remotion';
import { getColorFilter } from '../presets/colorPresets';
import type { ColorPreset } from '../types';

interface ColorGradeProps {
  preset: ColorPreset;
  children: React.ReactNode;
}

const ColorGrade: React.FC<ColorGradeProps> = ({ preset, children }) => {
  const filter = getColorFilter(preset);

  return (
    <AbsoluteFill style={{ filter }}>{children}</AbsoluteFill>
  );
};

export default ColorGrade;
