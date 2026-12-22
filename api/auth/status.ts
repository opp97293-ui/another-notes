import type { ServerResponse } from 'node:http';
import {
  handleAuthStatusEndpoint,
  type AuthRequest,
} from '../../src/utils/teamAuthServer.ts';

export default async function handler(req: AuthRequest, res: ServerResponse) {
  await handleAuthStatusEndpoint(req, res);
}
