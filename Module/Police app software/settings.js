// What both pages share: today's date and the agency's saved rules.
import { DEFAULT_POLICY, checkPolicy } from './fleet.js';

// "Today" is the real date. ?today=2026-12-08 sets another day for a demo or a test.
const asked = new URLSearchParams(location.search).get('today');
export const today = /^\d{4}-\d{2}-\d{2}$/.test(asked ?? '') ? asked : new Date().toISOString().slice(0, 10);

export const loadPolicy = () => {
  try { const p = JSON.parse(localStorage.getItem('aegis.policy.v1') ?? 'null'); if (p && checkPolicy(p).ok) return p; } catch { /* fall through */ }
  return { ...DEFAULT_POLICY };
};
