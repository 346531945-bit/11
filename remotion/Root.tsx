// @ts-nocheck
import React from 'react';
import { Composition } from 'remotion';
import './index.css';
import { FinalVideoRoot, getTotalFrames } from './FinalVideoRoot';
import type { VideoConfig } from './types';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="FinalVideo"
        component={FinalVideoRoot as React.FC<{ config: VideoConfig }>}
        durationInFrames={300}
        fps={30}
        width={1080}
        height={1920}
        calculateMetadata={({ props }) => {
          const totalFrames = getTotalFrames(props.config);
          const w = props.config.width || 1080;
          const h = props.config.height || 1920;
          return { durationInFrames: totalFrames, width: w, height: h };
        }}
        defaultProps={{
          config: {
            shots: [],
            showChineseSubtitle: true,
            width: 1080,
            height: 1920,
            fps: 30,
            hasIntro: false,
            hasOutro: false,
            brandName: '',
            bgmEnabled: true,
            bgmTrackId: 'upbeat-pop',
            bgmVolume: 0.3,
            bgmDucking: true,
            transitionStyle: 'fade',
            subtitleAnimation: 'fade',
            subtitlePosition: 'bottom',
            subtitleHighlightColor: 'gold',
            subtitleLanguage: 'vn',
            enableKenBurns: false,
            colorPreset: 'vivid',
            stickers: [],
            showProgressBar: false,
            showBrandWatermark: false,
            crf: 20,
            callToAction: '',
          },
        }}
      />
    </>
  );
};
