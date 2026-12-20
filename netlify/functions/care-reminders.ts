import { handleCareRequest } from '../../server/care/api.ts';
export default (request:Request) => handleCareRequest(request,'care-reminders');
export const config={path:'/api/care-reminders',rateLimit:{windowLimit:60,windowSize:60,aggregateBy:['ip','domain']}};
