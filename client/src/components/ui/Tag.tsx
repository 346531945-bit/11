import React from 'react';

export type TagColor = 'green' | 'blue' | 'pink' | 'red' | 'yellow' | 'gray';

interface TagProps {
  color: TagColor;
  children: React.ReactNode;
  className?: string;
}

const colorMap: Record<TagColor, string> = {
  green: 'bg-tag-green-bg text-tag-green-fg',
  blue: 'bg-tag-blue-bg text-tag-blue-fg',
  pink: 'bg-tag-pink-bg text-tag-pink-fg',
  red: 'bg-tag-red-bg text-tag-red-fg',
  yellow: 'bg-tag-yellow-bg text-tag-yellow-fg',
  gray: 'bg-tag-gray-bg text-tag-gray-fg',
};

const Tag: React.FC<TagProps> = ({ color, children, className = '' }) => {
  return (
    <span
      className={`inline-block px-2.5 py-1 rounded text-xs font-medium ${colorMap[color]} ${className}`}
    >
      {children}
    </span>
  );
};

export default Tag;
