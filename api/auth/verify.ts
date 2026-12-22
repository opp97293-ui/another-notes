import type { ServerResponse } from 'node:http';
import {
  handleAuthVerifyEndpoint,
  type AuthRequest,
} from '../../src/utils/teamAuthServer.ts';

export default async function handler(req: AuthRequest, res: ServerResponse) {
  await handleAuthVerifyEndpoint(req, res);
}
