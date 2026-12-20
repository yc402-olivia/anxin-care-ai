import { handleCareRequest } from '../../server/care/api.ts';
export default (request: Request) => handleCareRequest(request, 'record-history');
export const config = { path: '/api/record-history', rateLimit: {windowLimit:60,windowSize:60,aggregateBy:['ip','domain']} };
