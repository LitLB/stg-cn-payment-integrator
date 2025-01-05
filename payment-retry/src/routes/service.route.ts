import { Router } from 'express';
import { authenticate } from '../middleware/authenticate';
import { PaymentController } from '../controllers/payment.controller';

const serviceRouter = Router();
const paymentController = new PaymentController();

serviceRouter.get('/:id/retry', authenticate, paymentController.testCoupon)
serviceRouter.post('/:id/retry', authenticate, paymentController.retry)

export default serviceRouter;
