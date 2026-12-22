import type { ServerResponse } from 'node:http';
import { handleShortenEndpoint } from '../src/utils/shortenerServer.ts';
import type { AuthRequest } from '../src/utils/teamAuthServer.ts';

export default async function handler(req: AuthRequest, res: ServerResponse) {
  await handleShortenEndpoint(req, res);
}
