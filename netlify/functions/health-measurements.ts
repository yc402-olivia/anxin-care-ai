import { handleCareRequest } from '../../server/care/api.ts';
export default (request: Request) => handleCareRequest(request, 'health-measurements');
export const config = { path: '/api/health-measurements', rateLimit: {windowLimit:60,windowSize:60,aggregateBy:['ip','domain']} };
