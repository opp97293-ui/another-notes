import type { ServerResponse } from 'node:http';
import {
  handlePublicDownloadEndpoint,
  type PublicDriveRequest,
} from '../../src/utils/publicDriveHandlers.ts';

export default async function handler(
  req: PublicDriveRequest,
  res: ServerResponse
) {
  await handlePublicDownloadEndpoint(req, res);
}
