import { useState, useCallback, useRef } from 'react';

const MAX_HISTORY = 40;

export function useUndoRedo(initialValue = '') {
  const [value, setValueState] = useState(initialValue);
  const pastRef = useRef([]);
  const futureRef = useRef([]);
  const currentRef = useRef(initialValue);
  const [, setRevision] = useState(0);

  const setValue = useCallback((nextValueOrFn, { recordHistory = true } = {}) => {
    const nextVal =
      typeof nextValueOrFn === 'function' ? nextValueOrFn(currentRef.current) : nextValueOrFn;
    if (nextVal === currentRef.current) return;

    if (recordHistory) {
      pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY - 1)), currentRef.current];
      futureRef.current = [];
    }
    currentRef.current = nextVal;
    setValueState(nextVal);
    setRevision((r) => r + 1);
  }, []);

  const undo = useCallback(() => {
    if (pastRef.current.length === 0) return false;
    const prev = pastRef.current[pastRef.current.length - 1];
    pastRef.current = pastRef.current.slice(0, -1);
    futureRef.current = [currentRef.current, ...futureRef.current.slice(0, MAX_HISTORY - 1)];
    currentRef.current = prev;
    setValueState(prev);
    setRevision((r) => r + 1);
    return true;
  }, []);

  const redo = useCallback(() => {
    if (futureRef.current.length === 0) return false;
    const next = futureRef.current[0];
    futureRef.current = futureRef.current.slice(1);
    pastRef.current = [...pastRef.current.slice(-(MAX_HISTORY - 1)), currentRef.current];
    currentRef.current = next;
    setValueState(next);
    setRevision((r) => r + 1);
    return true;
  }, []);

  return {
    value,
    setValue,
    undo,
    redo,
    canUndo: pastRef.current.length > 0,
    canRedo: futureRef.current.length > 0,
  };
}
