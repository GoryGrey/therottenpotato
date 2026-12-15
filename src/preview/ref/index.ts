import { legal } from './legal';
import { labs } from './labs';
import { newsletter } from './newsletter';
import { series } from './series';
import { Hono } from 'hono';
import type { AppEnv } from '../../lib/env';
import { home } from './home';
import { product } from './product';
import { pages } from './pages';
import { info } from './info';

/**
 * The public site. These are the canonical routes (mounted at /), not a preview.
 * The folder name is kept so the design history stays traceable in git.
 */
export const routes = new Hono<AppEnv>();

routes.route('/', home);
routes.route('/', product);
routes.route('/', series);
routes.route('/', labs);
routes.route('/', newsletter);
routes.route('/', legal);
routes.route('/', pages);
routes.route('/', info);
