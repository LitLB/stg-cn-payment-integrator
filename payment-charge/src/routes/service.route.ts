import { Router } from 'express';
import { create, complete } from '../controllers/payment.controller';

const serviceRouter = Router();

serviceRouter.post('/create', create)
serviceRouter.post('/complete', complete)

export default serviceRouter;
