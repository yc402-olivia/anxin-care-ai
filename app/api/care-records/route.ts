import { handleCareRequest } from '../../../server/care/api.ts';

export const runtime = 'edge';
const handle = (request: Request) => handleCareRequest(request, 'care-records');
export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const DELETE = handle;
