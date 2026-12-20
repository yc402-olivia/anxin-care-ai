import { handleCareRequest } from '../../../server/care/api.ts';

export const runtime = 'edge';
const handle = (request: Request) => handleCareRequest(request, 'families');
export const GET = handle;
export const POST = handle;
