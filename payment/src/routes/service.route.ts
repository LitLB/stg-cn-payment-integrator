import { Router } from 'express';
import { paymentController } from '../controllers/payment.controller';

const serviceRouter = Router();

serviceRouter.post('/', paymentController);

export default serviceRouter;
