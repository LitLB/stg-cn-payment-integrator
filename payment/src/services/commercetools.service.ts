import { createApiRoot } from '../client/create.client.js'
import { logger } from '../utils/logger.utils'

const apiRoot = createApiRoot()

export const getOrderByID = async (orderID: string) => {
    try {
        const { body } = await apiRoot
            .orders()
            .withId({ ID: orderID })
            .get()
            .execute()

        return body
    } catch (error) {
        logger.error(`Get order by ID ${orderID} ${error}`)
        return null
    }
}

export const updateOrder = async (orderID: string, actions: any) => {
    try {
        const { body } = await apiRoot
            .orders()
            .withId({ ID: orderID })
            .post({ body: actions })
            .execute()

        return body
    } catch (error: any) {
        logger.error(`Update order ID ${orderID} ${error}`)
        return null
    }
}

export const getCustomObject = async (container: string, key: string) => {
    try {
        const { body } = await apiRoot
            .customObjects()
            .withContainerAndKey({
                container,
                key
            })
            .get()
            .execute()

        return body
    } catch (error: any) {
        logger.error(`Get custom object by container ${container} and key ${key} ${error}`)
        return null
    }
}

export const createOrUpdateCustomObject = async (payload: any) => {
    try {
        const { body } = await apiRoot
            .customObjects()
            .post({body: payload})
            .execute()

        return body
    } catch (error: any) {
        logger.error(`Create or update custom object ${error}`)
        return null
    }
}

export const createPayment = async (payload: any) => {
    try {
        const { body } = await apiRoot
            .payments()
            .post({ body: payload })
            .execute()

        return body
    } catch (error: any) {
        logger.error(`Create payment ${error}`)
        return null
    }
}

export const getPaymentByKey = async (paymentKey: any) => {
    try {
        const { body } = await apiRoot
            .payments()
            .withKey({ key: paymentKey })
            .get()
            .execute()

        return body
    } catch (error: any) {
        logger.error(`Get payment by key ${error}`)
        return null
    }
}

export const getOrderByPaymentID = async (paymentID: string) => {
    try {
        const { body: { results } } = await apiRoot
            .orders()
            .get({
                queryArgs: {
                    where: `paymentInfo(payments(id="${paymentID}"))`,
                },
            })
            .execute()

        return results
    } catch (error) {
        logger.error(`Get order by payment key ${paymentID} ${error}`)
        return []
    }
}

export const updatePayment = async (paymentID: string, actions: any) => {
    try {
        const { body } = await apiRoot
            .payments()
            .withId({ ID: paymentID })
            .post({ body: actions })
            .execute()

        return body
    } catch (error: any) {
        logger.error(`Update payment ID ${paymentID} ${error}`)
        return null
    }
}