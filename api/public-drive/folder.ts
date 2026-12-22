import type { ServerResponse } from 'node:http';
import {
  handlePublicFolderEndpoint,
  type PublicDriveRequest,
} from '../../src/utils/publicDriveHandlers.ts';

export default async function handler(
  req: PublicDriveRequest,
  res: ServerResponse
) {
  await handlePublicFolderEndpoint(req, res);
}
