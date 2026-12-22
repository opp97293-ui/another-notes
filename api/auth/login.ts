import type { ServerResponse } from 'node:http';
import {
  handleAuthLoginEndpoint,
  type AuthRequest,
} from '../../src/utils/teamAuthServer.ts';

export default async function handler(req: AuthRequest, res: ServerResponse) {
  await handleAuthLoginEndpoint(req, res);
}
