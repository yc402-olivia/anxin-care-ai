import { handleCareRequest } from '../../../server/care/api.ts';
export const runtime='edge';
export const GET=(request:Request)=>handleCareRequest(request,'care-arrangements');
export const POST=(request:Request)=>handleCareRequest(request,'care-arrangements');
export const PATCH=(request:Request)=>handleCareRequest(request,'care-arrangements');
