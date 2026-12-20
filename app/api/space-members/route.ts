import { handleCareRequest } from '../../../server/care/api.ts';
export const runtime = 'edge';
export const GET = (request: Request) => handleCareRequest(request, 'space-members');
export const POST = GET;
export const PATCH = GET;
