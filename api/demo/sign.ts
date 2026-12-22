import type { ServerResponse } from 'node:http';
import { handleDemoSignEndpoint } from '../../src/utils/demoPdfServer.ts';
import type { AuthRequest } from '../../src/utils/teamAuthServer.ts';

export default async function handler(req: AuthRequest, res: ServerResponse) {
  await handleDemoSignEndpoint(req, res);
}
