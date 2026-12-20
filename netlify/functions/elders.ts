import { handleCareRequest } from '../../server/care/api.ts';

export default (request: Request) => handleCareRequest(request, 'elders');
export const config = {
  path: '/api/elders',
  rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] },
};
