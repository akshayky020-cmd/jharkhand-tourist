/**
 * Controls how clearly-labelled demo inventory is treated by public APIs.
 *
 * Demo records are never silently relabelled as real inventory. In production
 * they are hidden from search, details, locks and new bookings unless an
 * operator explicitly opts in with ALLOW_DEMO_DATA=true (for a staging demo).
 */
export function isProductionRuntime(env: NodeJS.ProcessEnv = process.env, argv: string[] = process.argv): boolean {
  return env.NODE_ENV === 'production' || argv.includes('--production');
}

export function isDemoDataVisible(env: NodeJS.ProcessEnv = process.env, argv: string[] = process.argv): boolean {
  if (!isProductionRuntime(env, argv)) return true;
  return String(env.ALLOW_DEMO_DATA || '').trim().toLowerCase() === 'true';
}

export function isRazorpayLiveApproved(env: NodeJS.ProcessEnv = process.env): boolean {
  return String(env.RAZORPAY_LIVE_APPROVED || '').trim().toLowerCase() === 'true';
}
