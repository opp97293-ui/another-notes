import type { IncomingMessage, ServerResponse } from 'node:http';
import { handleDemoPdfEndpoint } from '../src/utils/demoPdfServer.ts';

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  await handleDemoPdfEndpoint(req, res);
}
