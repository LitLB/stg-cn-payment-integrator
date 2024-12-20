import { Router } from 'express';
import { create, complete, fail } from '../controllers/payment.controller';

const serviceRouter = Router();

serviceRouter.post('/create', create)
serviceRouter.post('/complete', complete)
serviceRouter.post('/:id/fail', fail)

export default serviceRouter;
