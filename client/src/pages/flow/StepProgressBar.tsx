import React from 'react';

interface StepItemProps {
  step: number;
  title: string;
  isActive: boolean;
  isCompleted: boolean;
  onClick?: () => void;
  isLast?: boolean;
  disabled?: boolean;
}

const StepItem: React.FC<StepItemProps> = ({
  step,
  title,
  isActive,
  isCompleted,
  onClick,
  isLast = false,
  disabled = false,
}) => {
  const handleClick = () => {
    if (disabled) return;
    onClick?.();
  };

  return (
    <div className="flex-1 flex items-center">
      <button
        type="button"
        onClick={handleClick}
        disabled={disabled}
        className={`flex flex-col items-center gap-2 group transition-opacity ${
          disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'
        }`}
      >
        <div
          className={`w-7 h-7 md:w-9 md:h-9 rounded-full flex items-center justify-center text-xs md:text-sm font-bold border-2 transition-colors ${
            isActive
              ? 'bg-primary text-primary-foreground border-primary'
              : isCompleted
                ? 'bg-primary/20 text-primary border-primary/50'
                : 'bg-card text-muted-foreground border-border'
          }`}
        >
          {isCompleted ? '✓' : step}
        </div>
        <span
          className={`text-[10px] md:text-xs whitespace-nowrap ${
             isActive
              ? 'text-foreground font-medium'
              : isCompleted
                ? 'text-primary'
                : 'text-muted-foreground'
          }`}
        >
          {title}
        </span>
      </button>
      {!isLast && (
        <div
          className={`flex-1 h-0.5 mx-1 md:mx-2 mb-5 md:mb-6 ${
            isCompleted ? 'bg-primary' : 'bg-border'
          }`}
        />
      )}
    </div>
  );
};

export interface StepProgressBarProps {
  currentStep: number;
  completedSteps: Set<number>;
  stepTitles: string[];
  onStepClick?: (step: number) => void;
}

const StepProgressBar: React.FC<StepProgressBarProps> = ({
  currentStep,
  completedSteps,
  stepTitles,
  onStepClick,
}) => {
  return (
    <div className="overflow-x-auto pb-2 md:overflow-visible md:pb-0">
      <div className="flex items-center min-w-max md:min-w-0">
      {stepTitles.map((title: string, index: number) => {
        const stepNum = index + 1;
        return (
          <StepItem
            key={index}
            step={stepNum}
            title={title}
            isActive={currentStep === stepNum}
            isCompleted={completedSteps.has(stepNum)}
            onClick={() => onStepClick?.(stepNum)}
            isLast={index === stepTitles.length - 1}
            disabled={stepNum > currentStep}
          />
        );
      })}
      </div>
    </div>
  );
};

export default StepProgressBar;
