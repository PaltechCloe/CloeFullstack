import { useEffect, useRef } from 'react';

export const useLongPress = (onLongPress, duration = 500, options = {}) => {
  const timerRef = useRef(null);
  const startPointRef = useRef(null);
  const didLongPressRef = useRef(false);
  const callbackRef = useRef(onLongPress);
  callbackRef.current = onLongPress;

  const clearTimer = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => clearTimer, []);

  const handlePointerDown = (event) => {
    if (event.button !== 0) return;
    if (options.selector && !event.target.closest(options.selector)) return;

    clearTimer();
    didLongPressRef.current = false;
    startPointRef.current = { x: event.clientX, y: event.clientY };
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      didLongPressRef.current = true;
      callbackRef.current?.(event, { context: options.context });
    }, duration);
  };

  const handlePointerMove = (event) => {
    const startPoint = startPointRef.current;
    if (!startPoint || timerRef.current === null) return;

    if (Math.hypot(event.clientX - startPoint.x, event.clientY - startPoint.y) > 10) {
      clearTimer();
      startPointRef.current = null;
    }
  };

  const handlePointerUp = () => {
    clearTimer();
    startPointRef.current = null;
  };

  const handleClickCapture = (event) => {
    if (!didLongPressRef.current) return;
    didLongPressRef.current = false;
    event.preventDefault();
    event.stopPropagation();
  };

  return {
    onPointerDown: handlePointerDown,
    onPointerMove: handlePointerMove,
    onPointerUp: handlePointerUp,
    onPointerCancel: handlePointerUp,
    onPointerLeave: handlePointerUp,
    onClickCapture: handleClickCapture,
  };
};