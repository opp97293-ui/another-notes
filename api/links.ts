import type { ServerResponse } from 'node:http';
import { handleLinksEndpoint } from '../src/utils/linkHistoryServer.ts';
import type { AuthRequest } from '../src/utils/teamAuthServer.ts';

export default async function handler(req: AuthRequest, res: ServerResponse) {
  await handleLinksEndpoint(req, res);
}
