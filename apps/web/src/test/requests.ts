import { http as rest } from 'msw';

import { okReply } from './envelope';
import { server } from './server';

// Records the JSON body of every POST to `path`, and answers with `reply`.
export function recordPosts(
  path: string,
  reply: () => Response | Promise<Response> = () => okReply(null),
) {
  const bodies: unknown[] = [];
  server.use(
    rest.post(path, async ({ request }) => {
      const text = await request.text();
      bodies.push(text ? JSON.parse(text) : null);
      return reply();
    }),
  );
  return bodies;
}
