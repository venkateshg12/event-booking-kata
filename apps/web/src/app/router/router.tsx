import { createBrowserRouter } from 'react-router';

import { routes } from './routes';

// Made once, outside React (React Router docs). Tests use a memory router
// with the same routes instead.
export const router = createBrowserRouter(routes);
