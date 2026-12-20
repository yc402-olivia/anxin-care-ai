import { handleCareRequest } from '../../server/care/api.ts';
export default (request: Request) => handleCareRequest(request, 'space-members');
export const config = { path: '/api/space-members', rateLimit: {windowLimit:30,windowSize:60,aggregateBy:['ip','domain']} };
