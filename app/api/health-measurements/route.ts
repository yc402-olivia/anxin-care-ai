import { handleCareRequest } from '../../../server/care/api.ts';
export const runtime = 'edge';
export const GET = (request: Request) => handleCareRequest(request, 'health-measurements');
export const POST = GET;
