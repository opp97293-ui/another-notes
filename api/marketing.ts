import type { ServerResponse } from 'node:http';
import { handleMarketingEndpoint } from '../src/utils/marketingServer.ts';
import type { AuthRequest } from '../src/utils/teamAuthServer.ts';

export default async function handler(req: AuthRequest, res: ServerResponse) {
  await handleMarketingEndpoint(req, res);
}
