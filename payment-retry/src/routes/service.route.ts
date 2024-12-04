import { Router } from 'express';
import { retry } from '../controllers/payment.controller';

const serviceRouter = Router();

serviceRouter.post('/:id/retry', retry)

export default serviceRouter;
