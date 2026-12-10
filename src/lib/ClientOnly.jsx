'use client';
import { useEffect, useState } from 'react';

/**
 * The screens read the theme, sign-in state and sidebar state from
 * localStorage while they render, so they are rendered in the browser only.
 */
export default function ClientOnly({ children }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? children : null;
}
