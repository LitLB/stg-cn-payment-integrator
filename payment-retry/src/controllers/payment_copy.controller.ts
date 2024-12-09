import { Request, Response } from 'express'
import { logger } from '../utils/logger.utils'
import { getOrderByID, getCustomObject, createOrUpdateCustomObject } from '../services/commercetools.service'
import { PaymentService } from '../services/payment.service';
import Joi from 'joi';

const PAYMENT_CONTAINER = 'payment-omise'
const paymentService = new PaymentService();

export const retry = async (req: Request, res: Response) => {
    try {
        const { id } = req.params
        const body = req.body
        logger.info(`Retry payment order ${id}: ${JSON.stringify(body)}`)

        const { error } = retrySchema.validate(body, { abortEarly: false });

        if (error) {
            res.status(400).send({ errors: error.details.map(err => err.message) })
            return
        }

        const order = await getOrderByID(id)
        if (order) {
            logger.info(`Start retry payment process: ${id}`)

            const paymentKey = `${PAYMENT_CONTAINER}-${order?.cart?.id}`

            const customObject = await getCustomObject(PAYMENT_CONTAINER, paymentKey)
            const exitingPayments = customObject?.value
            if (!exitingPayments) {
                res.status(404).send({ errors: [ 'Selected payment option is not found' ] })
                return
            }
            logger.info(`Get existing payment: ${JSON.stringify(exitingPayments)}`)

            const payload = paymentService.wrapPaymentCustomObject(PAYMENT_CONTAINER, paymentKey, body, exitingPayments)
            const result = await createOrUpdateCustomObject(payload)
            if (!result) {
                res.status(500).send({ errors: [ 'Update payment custom object error' ] })
                return
            }
            logger.info(`Update payment custom object : ${paymentKey}`)

            res.status(200).send(result)
            logger.info(`End complete charge process: ${id}`)
            return

        } else {
            res.status(404).send({ errors: [ 'Order is not found' ] })
            return
        }

    } catch (error) {
        logger.error(`Bad request: ${JSON.stringify(error)}`)
        res.status(500).send()
        return
    }
}

const retrySchema = Joi.object({
    key: Joi.string().required().messages({
        'string.empty': 'key must be a non-empty string.',
        'any.required': 'key is required.',
    }),
    source: Joi.string().allow('').required().messages({
        'any.required': 'source is required.',
    }),
    token: Joi.string().allow('').required().messages({
        'any.required': 'token is required.',
    }),
});