export const isDemoMode = env => env.ACCESSHUB_DEMO_MODE === '1';

export function demoAccess(user, enabled, view, adminField = 'isAdmin') {
  if (!enabled || !user) return user;
  if (view === 'visitor' || view === 'organization') return { ...user, role: view, [adminField]: false, demoView: view };
  return { ...user, [adminField]: true };
}
