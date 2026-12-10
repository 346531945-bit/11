import React from 'react';

interface SectionTitleProps {
  children: React.ReactNode;
  className?: string;
}

const SectionTitle: React.FC<SectionTitleProps> = ({ children, className = '' }) => {
  return (
    <h2 className={`text-lg font-semibold mb-4 pl-3 border-l-[3px] border-l-primary ${className}`}>
      {children}
    </h2>
  );
};

export default SectionTitle;
