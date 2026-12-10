'use client';
import { useEffect, useState } from 'react';
import { loadSession } from './session';

/**
 * Loads the signed-in student before showing a screen. The screens read
 * sign-in state, theme and sidebar state from localStorage while they render,
 * so they are rendered in the browser only.
 */
export default function ScreenGate({ children }) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let live = true;
    loadSession().then(() => live && setReady(true));
    return () => { live = false; };
  }, []);
  return ready ? children : null;
}
