import { UpdateAction } from '@commercetools/sdk-client-v2';
import { HTTP_STATUSES } from "../constants/http.constant";

export interface ResponseInterfaceSuccess {
  actions: Array<UpdateAction>;
}

export interface ResponseInterfaceError {
  errors: Array<unknown>;
}
export interface ApiResponse<T = any> {
  statusCode: HTTP_STATUSES;
  statusMessage: string;
  errorCode?: string;
  message?: string;
  data?: T;
}