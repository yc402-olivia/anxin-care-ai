import { handleCareRequest } from '../../../server/care/api.ts';

export const runtime = 'edge';
const handle = (request: Request) => handleCareRequest(request, 'elders');
export const GET = handle;
export const POST = handle;
export const PATCH = handle;
