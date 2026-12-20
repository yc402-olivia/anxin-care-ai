import { handleCareRequest } from '../../server/care/api.ts';

export default (request: Request) => handleCareRequest(request, 'elder-access');
export const config = {
  path: '/api/elder-access',
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
