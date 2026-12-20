import { handleCareRequest } from '../../server/care/api.ts';

export default (request: Request) => handleCareRequest(request, 'family-members');
export const config = {
  path: '/api/family-members',
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
