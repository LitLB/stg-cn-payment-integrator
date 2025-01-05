import { Request, Response } from 'express';
import { PaymentService } from '../services/payment.service';
import { EXCEPTION_MESSAGES, RESPONSE_MESSAGES } from '../utils/messages.utils';
import { ResponseType } from '../types/response.type';

export class PaymentController {
    private paymentService: PaymentService;

    constructor() {
        this.paymentService = new PaymentService();
    }

    public testCoupon = async (req: Request, res: Response): Promise<Response> => {
        try {

            const accessToken = (req as any).accessToken as string;
            const { id } = req.params;
            const body = req.body

            console.log('accessToken', accessToken);
            console.log('id', id);
            console.log('body', body);

            const response = await this.paymentService.testCoupon(accessToken, id, body);

            return res.status(200).json(response);
        } catch (error: any) {
            let statusCode,statusMessage
            if (error?.body) {
                statusCode = error.body.statusCode || 500;
                statusMessage = error.body.message || EXCEPTION_MESSAGES.SERVER_ERROR;
            } else {
                statusCode = error.statusCode || 500;
                statusMessage = error.statusMessage || EXCEPTION_MESSAGES.SERVER_ERROR;
            }
            return res.status(statusCode).json({
                statusCode,
                statusMessage
            });
        }
    }

    public retry = async (req: Request, res: Response): Promise<Response> => {
        try {
            // TODO: STEP #1 - Validate Request Body
            const accessToken = (req as any).accessToken as string;
            const { id } = req.params;
            const body = req.body
            const payment = body.payment
            const payload = {
                payment
            };
            const validateList = body.validateList || []

            const order = await this.paymentService.retryPayment(accessToken, payload, id, validateList);

            let response: ResponseType
            if (order) {
                response = {
                    statusCode: 200,
                    statusMessage: RESPONSE_MESSAGES.SUCCESS,
                    data: order,
                };
            } else {
                response = {
                    statusCode: 404,
                    statusMessage: "The order conditions do not match the retry payment process."
                };
            }

            return res.status(200).json(response);
        } catch (error: any) {
            let statusCode,statusMessage
            if (error?.body) {
                statusCode = error.body.statusCode || 500;
                statusMessage = error.body.message || EXCEPTION_MESSAGES.SERVER_ERROR;
            } else {
                statusCode = error.statusCode || 500;
                statusMessage = error.statusMessage || EXCEPTION_MESSAGES.SERVER_ERROR;
            }
            return res.status(statusCode).json({
                statusCode,
                statusMessage
            });
        }
    }
}