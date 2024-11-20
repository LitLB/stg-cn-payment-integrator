import { Request, Response } from 'express'
import { logger } from '../utils/logger.utils'
import { getOrderByID, updateOrder } from '../services/commercetools.service'
import { wrapCustomType } from '../services/order.service'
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
            const actions = await wrapCustomType(order.version, order?.custom, body)
            const result = await updateOrder(order.id, actions)
            if (result.statusCode !== 200) {
                res.status(500).send({ errors: [ result?.message ]})
                return
            }

            res.status(200).send({
                authorize_uri: "https://pay.omise.co/payments/pay2_test_61t6y9sv099h5v611e8/authorize?acs=false"
            })
        } else {
            res.status(400).send({ errors: [ 'Order is not found' ]})
        }


    } catch (error) {
        logger.error(`Bad request: ${error}`)
        res.status(500).send()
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

