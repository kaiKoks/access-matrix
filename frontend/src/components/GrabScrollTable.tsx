import React, { useState, useRef } from 'react';
export const GrabScrollTable: React.FC<{
  children: React.ReactNode;
  onDragStateChange?: (moved: boolean) => void;
}> = ({ children, onDragStateChange }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isGrabbing, setIsGrabbing] = useState(false);

  const dragInfo = useRef({
    isDown: false,
    startX: 0,
    startY: 0,
    scrollLeft: 0,
    scrollTop: 0,
    moved: false,
  });

  const handleMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement;
    if (target.closest('input, textarea, select, button, a')) return;

    const container = containerRef.current;
    if (!container) return;

    dragInfo.current = {
      isDown: true,
      startX: e.pageX - container.offsetLeft,
      startY: e.pageY - container.offsetTop,
      scrollLeft: container.scrollLeft,
      scrollTop: container.scrollTop,
      moved: false,
    };
    onDragStateChange?.(false);
    setIsGrabbing(true);
  };

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!dragInfo.current.isDown || !containerRef.current) return;

    const container = containerRef.current;
    const x = e.pageX - container.offsetLeft;
    const y = e.pageY - container.offsetTop;
    const walkX = x - dragInfo.current.startX;
    const walkY = y - dragInfo.current.startY;

    if (Math.abs(walkX) > 5 || Math.abs(walkY) > 5) {
      dragInfo.current.moved = true;
      onDragStateChange?.(true);
    }

    if (dragInfo.current.moved) {
      e.preventDefault();
      container.scrollLeft = dragInfo.current.scrollLeft - walkX;
      container.scrollTop = dragInfo.current.scrollTop - walkY;
    }
  };

  const stopDragging = () => {
    if (dragInfo.current.isDown) {
      dragInfo.current.isDown = false;
      setIsGrabbing(false);
    }
  };

  return (
    <div
      ref={containerRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={stopDragging}
      onMouseLeave={stopDragging}
      className={`overflow-auto max-h-[calc(100vh-175px)] ${
        isGrabbing ? 'cursor-grabbing select-none' : 'cursor-grab'
      }`}
    >
      {children}
    </div>
  );
};
