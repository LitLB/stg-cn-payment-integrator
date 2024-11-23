import { Request, Response } from 'express'
import { logger } from '../utils/logger.utils'
import { getOrderByID, updateOrder, getCustomObjectByKey, createPayment } from '../services/commercetools.service'
import { wrapCustomTypeOrder, wrapUpdatePaymentVerified } from '../services/order.service'
import { createCharge, wrapOmiseCharge } from '../services/omise.service'
import { verifyPayment, wrapPayment } from '../services/payment.service'

import Joi from 'joi';

export const paymentController = async (req: Request, res: Response) => {
    try {
        const body = req.body
        logger.info(`Accept T&C Request: ${JSON.stringify(body)}`)

        const { error } = entrySchema.validate(body, { abortEarly: false });

        if (error) {
            res.status(500).send({errors: error.details.map(err => err.message)});
            return
        }

        const order = await getOrderByID(body.orderId)
        
        if (order) {
            var payload = {}

            payload = wrapCustomTypeOrder(order.version, order?.custom, body)
            var orderResult = await updateOrder(order.id, payload)
            if (!orderResult) {
                res.status(500).send({ errors: [ 'Update acception T&C error' ]})
                return
            }

            var customObject = await getCustomObjectByKey('payment-omise', `payment-omise-${order?.cart?.id}`)
            const selectedPayment = customObject?.value?.[0]
            if (!selectedPayment) {
                res.status(400).send({ errors: [ 'Selected payment option is not found' ]})
                return
            }

            customObject = await getCustomObjectByKey('paymentOptions', selectedPayment.paymentOptionKey)
            const paymentConfig = customObject?.value
            if (!paymentConfig) {
                res.status(400).send({ errors: [ 'Payment option configuration is not found' ]})
                return
            }

            if (!verifyPayment(paymentConfig, order.totalPrice)) {
                res.status(500).send({ errors: [ 'Verify payment fail' ]})
                return
            }

            payload = wrapOmiseCharge(order.id, order.totalPrice, selectedPayment)
            const charge = await createCharge(payload)
            if (!charge) {
                res.status(500).send({ errors: [ 'Create charge error' ]})
                return
            }

            payload = wrapPayment(selectedPayment.paymentOptionKey, charge, paymentConfig, order.totalPrice)
            const payment = await createPayment(payload)
            if (!payment) {
                res.status(500).send({ errors: [ 'Create payment error' ]})
                return
            }
            
            payload = wrapUpdatePaymentVerified(orderResult.version, payment.id)
            orderResult = await updateOrder(order.id, payload)
            if (!orderResult) {
                res.status(500).send({ errors: [ 'Update order payment verification error' ]})
                return
            }

            res.status(200).send({
                statusCode: 200,
                authorize_uri: charge.authorize_uri
            })
            return

        } else {
            res.status(400).send({ errors: [ 'Order is not found' ]})
        }


    } catch (error) {
        logger.error(`Bad request: ${JSON.stringify(error)}`)
        res.status(500).send({ errors: [ error ] })
        return
    }
}

const entrySchema = Joi.object({
    entryUid: Joi.string().required().messages({
        'string.empty': 'entryUid must be a non-empty string.',
        'any.required': 'entryUid is required.',
    }),
    entryVersion: Joi.number().required().messages({
        'number.base': 'entryVersion must be a number.',
        'any.required': 'entryVersion is required.',
    }),
    orderId: Joi.string()
        .pattern(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i)
        .required()
        .messages({
            'string.empty': 'orderId must be a non-empty string.',
            'string.pattern.base': 'orderId must be a valid UUID.',
            'any.required': 'orderId is required.',
        }),
    acceptTnC: Joi.boolean().required().messages({
        'boolean.base': 'acceptTnC must be a boolean.',
        'any.required': 'acceptTnC is required.',
    }),
});

