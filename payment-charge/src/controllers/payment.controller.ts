import { Request, Response } from 'express'
import { logger } from '../utils/logger.utils'
import { getOrderByID, updateOrder, getCustomObject, createPayment, getPaymentByKey, getOrderByPaymentID, updatePayment } from '../services/commercetools.service'
import { wrapCustomTypeOrder, wrapUpdatePaymentVerified, wrapUpdatePaymentSuccess, wrapUpdatePaymentFail, buildOrderAdditionalCharge, buildOrderAdditionalComplete, updateOrderAdditional } from '../services/order.service'
import { createCharge, retrieveCharge, wrapOmiseCharge } from '../services/omise.service'
import { verifyPayment, wrapPayment, wrapUpdatePayment } from '../services/payment.service'
import { closeCustomerSession } from '../services/talon-one.service'
import { omiseConfig } from '../utils/config.utils'
import { ORDER_ADDITIONAL_INFO } from '../constants/ct.constant';
import Joi from 'joi';
import dayjs from 'dayjs'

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
            if (order.orderState !== 'Open' || order.paymentState === 'Paid') {
                logger.info(`Order ${order.id} orderState = ${order.orderState} and paymentState = ${order.paymentState} can not update`)
                res.status(500).send({ errors: [ 'OrderState and PaymentState can not charge' ] })
                return
            }

            logger.info(`Start create charge process: ${order.id}`)
            let payload = {}
            payload = wrapCustomTypeOrder(order.version, order?.custom, body)
            let orderResult = await updateOrder(order.id, payload)
            if (!orderResult) {
                res.status(500).send({ errors: [ 'Update acception T&C error' ] })
                return
            }
            logger.info(`Update t&c order id: ${orderResult.id}`)

            let customObject = await getCustomObject(PAYMENT_CONTAINER, `${PAYMENT_CONTAINER}-${order?.cart?.id}`)
            const selectedPayment = customObject?.value?.[customObject?.value.length - 1]
            if (!selectedPayment) {
                res.status(404).send({ errors: [ 'Selected payment option is not found' ] })
                return
            }
            logger.info(`Get seleted payment: ${JSON.stringify(selectedPayment)}`)

            customObject = await getCustomObject('paymentOptions', selectedPayment.paymentOptionKey)
            const paymentConfig = customObject
            if (!paymentConfig) {
                res.status(404).send({ errors: [ 'Payment option configuration is not found' ] })
                return
            }
            logger.info(`Get payment config: ${JSON.stringify(paymentConfig)}`)

            if (!verifyPayment(paymentConfig.value, order.totalPrice)) {
                res.status(400).send({ errors: [ 'Verify payment fail' ] })
                return
            }
            logger.info(`Verifying payment success`)

            payload = wrapOmiseCharge(order.id, order.totalPrice, selectedPayment, paymentConfig)
            const charge = await createCharge(payload)
            if (!charge) {
                res.status(500).send({ errors: [ 'Create charge error' ] })
                return
            }
            logger.info(`Create omise charge id: ${charge.id}`)

            payload = wrapPayment(selectedPayment.paymentOptionKey, charge, paymentConfig.value, order.totalPrice)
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

            const orderAdditional = await getCustomObject(ORDER_ADDITIONAL_INFO, order.id)
            const build = buildOrderAdditionalCharge(orderAdditional, charge)
            const orderAdditionalResult = await updateOrderAdditional(order.id, build.value)
            if (!orderAdditionalResult) {
                res.status(500).send({ errors: [ 'Update OrderAdditional error' ] })
                return
            }
            logger.info(`Update OrderAdditional: ${order.id}`)

            logger.info(`End create charge process: ${order.id}`)
            const authorize_uri = selectedPayment.paymentOptionKey === 'promptpay' ? `${omiseConfig().merchant_url}/payment/qr-code?order=${order.id}` : charge.authorize_uri
            res.status(200).send({ authorize_uri })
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
        const order = orders[0]
        if (!order) {
            res.status(500).send()
            return
        }
        logger.info(`Get order id: ${order.id}`)

        if (order.orderState !== 'Open' || order.paymentState === 'Paid') {
            logger.info(`Order ${order.id} orderState = ${order.orderState} and paymentState = ${order.paymentState} can not update`)
            res.status(500).send()
            return
        }

        let payload = {}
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

            const orderAdditional = await getCustomObject(ORDER_ADDITIONAL_INFO, order.id)
            if (!orderAdditional) {
                logger.info(`Not Found OrderAdditional: ${order.id}`)
                res.status(500).send()
                return;
            }
            const build = buildOrderAdditionalComplete(orderAdditional, charge);
            const updateResult = await updateOrderAdditional(order.id, build.value);
            if (!updateResult) {
                res.status(500).send()
                return;
            }
            logger.info(`Update OrderAdditional: ${updateResult.id}`);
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

export const fail = async (req: Request, res: Response) => {
    try {
        const id = req.params.id
        logger.info(`Fail payment order: ${id}`)
        logger.info(`Start fail charge process: ${id}`)

        const order = await getOrderByID(id)
        if (!order) {
            res.status(500).send({ errors: [ `Order ${id} not found` ] })
            return
        }
        logger.info(`Get order id: ${order.id}`)

        if (order.orderState !== 'Open' || order.paymentState === 'Paid') {
            logger.info(`Order ${order.id} orderState = ${order.orderState} and paymentState = ${order.paymentState} can not update`)
            res.status(500).send({ errors: [ `Order ${order.id} orderState = ${order.orderState} and paymentState = ${order.paymentState} can not update` ] })
            return
        }

        var payload = {}

        const payment = order.paymentInfo?.payments?.[order.paymentInfo?.payments.length - 1]?.obj
        if (payment) {
            const charge = await retrieveCharge(payment?.key)
            const now = dayjs().toISOString()

            if (charge && (payment && payment.transactions.length < 2)) {
                payload = wrapUpdatePayment(payment.version, charge, now)
                const paymentResult = await updatePayment(payment.id, payload)
                if (!paymentResult) {
                    res.status(500).send({ errors: [ `Update payment ${payment.id} fail` ] })
                    return
                }
                logger.info(`Update payment id: ${paymentResult.id}`)
            }
        }

        payload = wrapUpdatePaymentFail(order.version)
        const orderResult = await updateOrder(order.id, payload)
        if (!orderResult) {
            res.status(500).send({ errors: [ `Update order ${order.id}` ] })
            return
        }
        logger.info(`Update order id: ${orderResult.id}`)

        res.status(200).send()
        logger.info(`End fail charge process: ${order.id}`)
        return

    } catch (error) {
        logger.error(`Bad request: ${JSON.stringify(error)}`)
        res.status(500).send({ errors: [ error ] })
        return
    }
}

const chargeSchema = Joi.object({
    entryUid: Joi.string().required().messages({
        'string.empty': 'entryUid must be a non-empty string.',
        'any.required': 'entryUid is required.',
    }),
    entryVersion: Joi.number().required().messages({
        'number.base': 'entryVersion must be a number.',
        'any.required': 'entryVersion is required.',
    }),
    entryLanguage: Joi.string().required().messages({
        'string.empty': 'entryLanguage must be a non-empty string.',
        'any.required': 'entryLanguage is required.',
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

