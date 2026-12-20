import { handleCareRequest } from '../../server/care/api.ts';

export default (request: Request) => handleCareRequest(request, 'care-records');
export const config = {
  path: '/api/care-records',
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
