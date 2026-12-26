import type express from 'express';
import { registerPublicRoutes } from './publicRoutes.ts';
import { registerAuthRoutes } from './authRoutes.ts';
import { registerBookingRoutes } from './bookingRoutes.ts';
import { registerAdminRoutes } from './adminRoutes.ts';
import { registerOperationsRoutes } from './operationsRoutes.ts';

export function registerApiRoutes(
  app: express.Express,
  options: { isProd: boolean }
): void {
  registerPublicRoutes(app);
  registerAuthRoutes(app, options.isProd);
  registerBookingRoutes(app);
  registerAdminRoutes(app);
  registerOperationsRoutes(app);
}
