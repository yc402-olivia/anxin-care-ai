import { handleCareRequest } from '../../server/care/api.ts';

export default (request: Request) => handleCareRequest(request, 'families');
export const config = {
  path: '/api/families',
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
