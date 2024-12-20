import { createApiRoot } from '../client/create.client.js'
import { logger } from '../utils/logger.utils'
import type { CustomObjectDraft, CustomObject } from '@commercetools/platform-sdk';

const apiRoot = createApiRoot()

export const getOrderByID = async (orderID: string) => {
    try {
        const { body } = await apiRoot
            .orders()
            .withId({ ID: orderID })
            .get({
                queryArgs: {
                    expand: `paymentInfo.payments[*]`,
                },
            })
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
    let result!: CustomObject;
    try {
        const { body } = await apiRoot
            .customObjects()
            .withContainerAndKey({
                container,
                key
            })
            .get()
            .execute()

        return body;
    } catch (error: any) {
        logger.error(`Get custom object by container ${container} and key ${key} ${error}`)
        return result;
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

export const createOrUpdateCustomObject = async (customObjectDraft: CustomObjectDraft) => {
    let result!: CustomObject;
    try {
        const { body } = await apiRoot
            .customObjects()
            .post({ body: customObjectDraft })
            .execute()

        return body;
    } catch (error: any) {
        logger.error(`Update CustomObject ${customObjectDraft} ${error}`)
        return result;
    }
}