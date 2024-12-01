import { Router } from 'express';
import { create, complete, retry } from '../controllers/payment.controller';

const serviceRouter = Router();

serviceRouter.post('/', create)
serviceRouter.post('/complete', complete)
serviceRouter.post('/:id/retry', retry)

export default serviceRouter;
