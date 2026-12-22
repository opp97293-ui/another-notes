import type { ServerResponse } from 'node:http';
import {
  handleAuthSetupEndpoint,
  type AuthRequest,
} from '../../src/utils/teamAuthServer.ts';

export default async function handler(req: AuthRequest, res: ServerResponse) {
  await handleAuthSetupEndpoint(req, res);
}
