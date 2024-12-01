import { Request, Response } from 'express'
import { logger } from '../utils/logger.utils'
import { getOrderByID, updateOrder, getCustomObject, createOrUpdateCustomObject, createPayment, getPaymentByKey, getOrderByPaymentID, updatePayment } from '../services/commercetools.service'
import { wrapCustomTypeOrder, wrapUpdatePaymentVerified, wrapUpdatePaymentSuccess, wrapUpdatePaymentFail } from '../services/order.service'
import { createCharge, wrapOmiseCharge } from '../services/omise.service'
import { verifyPayment, wrapPayment, wrapUpdatePayment, wrapPaymentCustomObject } from '../services/payment.service'
import { closeCustomerSession } from '../services/talon-one.service'
import Joi from 'joi';

const PAYMENT_CONTAINER = 'payment-omise'

export const create = async (req: Request, res: Response) => {
    try {
        const body = req.body
        logger.info(`Accept T&C Request: ${JSON.stringify(body)}`)

        const { error } = chargeSchema.validate(body, { abortEarly: false });

        if (error) {
            res.status(400).send({ errors: error.details.map(err => err.message) })
            return
        }

        const order = await getOrderByID(body.orderId)
        
        if (order) {
            logger.info(`Start create charge process: ${order.id}`)
            var payload = {}

            payload = wrapCustomTypeOrder(order.version, order?.custom, body)
            var orderResult = await updateOrder(order.id, payload)
            if (!orderResult) {
                res.status(500).send({ errors: [ 'Update acception T&C error' ] })
                return
            }
            logger.info(`Update t&c order id: ${orderResult.id}`)

            var customObject = await getCustomObject(PAYMENT_CONTAINER, `${PAYMENT_CONTAINER}-${order?.cart?.id}`)
            const selectedPayment = customObject?.value?.[0]
            if (!selectedPayment) {
                res.status(404).send({ errors: [ 'Selected payment option is not found' ] })
                return
            }
            logger.info(`Get seleted payment: ${JSON.stringify(selectedPayment)}`)

            customObject = await getCustomObject('paymentOptions', selectedPayment.paymentOptionKey)
            const paymentConfig = customObject?.value
            if (!paymentConfig) {
                res.status(404).send({ errors: [ 'Payment option configuration is not found' ] })
                return
            }
            logger.info(`Get payment config: ${JSON.stringify(paymentConfig)}`)

            if (!verifyPayment(paymentConfig, order.totalPrice)) {
                res.status(400).send({ errors: [ 'Verify payment fail' ] })
                return
            }
            logger.info(`Verifying payment success`)

            payload = wrapOmiseCharge(order.id, order.totalPrice, selectedPayment)
            const charge = await createCharge(payload)
            if (!charge) {
                res.status(500).send({ errors: [ 'Create charge error' ] })
                return
            }
            logger.info(`Create omise charge id: ${charge.id}`)

            payload = wrapPayment(selectedPayment.paymentOptionKey, charge, paymentConfig, order.totalPrice)
            const payment = await createPayment(payload)
            if (!payment) {
                res.status(500).send({ errors: [ 'Create payment error' ] })
                return
            }
            logger.info(`Create payment id: ${payment.id}`)
            
            payload = wrapUpdatePaymentVerified(orderResult.version, payment.id)
            orderResult = await updateOrder(order.id, payload)
            if (!orderResult) {
                res.status(500).send({ errors: [ 'Update order error' ] })
                return
            }
            logger.info(`Update order id: ${orderResult.id}`)

            logger.info(`End create charge process: ${order.id}`)
            res.status(200).send({ authorize_uri: charge.authorize_uri })
            return

        } else {
            res.status(404).send({ errors: [ 'Order is not found' ] })
            return
        }

    } catch (error) {
        logger.error(`Bad request: ${JSON.stringify(error)}`)
        res.status(500).send({ errors: [ error ] })
        return
    }
}

export const complete = async (req: Request, res: Response) => {
    try {
        const body = req.body
        logger.info(`Omise webhook payload: ${JSON.stringify(body)}`)
        if (!body || body.key !== 'charge.complete') {
            res.status(400).send()
            return
        }
        
        const charge = body.data
        logger.info(`Start complete charge process: ${charge.id}`)

        const payment = await getPaymentByKey(charge.id)
        if (!payment) {
            res.status(500).send()
            return
        }
        logger.info(`Get payment id: ${payment.id}`)
        
        const orders = await getOrderByPaymentID(payment.id)
        var order = orders[0]
        if (!order) {
            res.status(500).send()
            return
        }
        logger.info(`Get order id: ${order.id}`)

        var payload = {}
        payload = (charge.capture && charge.paid) ? wrapUpdatePaymentSuccess(order.version) : wrapUpdatePaymentFail(order.version)
        const orderResult = await updateOrder(order.id, payload)
        if (!orderResult) {
            res.status(500).send()
            return
        }
        logger.info(`Update order id: ${orderResult.id}`)

        payload = wrapUpdatePayment(payment.version, charge, body.created_at)
        const paymentResult = await updatePayment(payment.id, payload)
        if (!paymentResult) {
            res.status(500).send()
            return
        }
        logger.info(`Update payment id: ${paymentResult.id}`)

        if (charge.paid) {
            if (order.cart) {
                const session = await closeCustomerSession(order.cart.id)
                if (session) logger.info(`Closed cart session: ${order.cart.id}`)
            } else {
                logger.info(`No cart in order: ${order.id}`)
            }
        }

        res.status(200).send()
        logger.info(`End complete charge process: ${charge.id}`)
        return

    } catch (error) {
        logger.error(`Bad request: ${JSON.stringify(error)}`)
        res.status(500).send()
        return
    }
}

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

            const payload = wrapPaymentCustomObject(PAYMENT_CONTAINER, paymentKey, body, exitingPayments)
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

const chargeSchema = Joi.object({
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

