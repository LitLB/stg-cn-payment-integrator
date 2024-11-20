import { createApiRoot } from '../client/create.client.js'
import { logger } from '../utils/logger.utils'

const apiRoot = createApiRoot()

export const getOrderByID = async (orderID: string) => {
    try {
        const { body }  = await apiRoot
            .orders()
            .withId({ ID: orderID })
            .get()
            .execute()

        return body
    } catch (error) {
        logger.error(`Bad request: ${error}`)
        return null
    }
}

export const updateOrder = async (orderID: string, actions: any) => {
    try {
        const result = await apiRoot
            .orders()
            .withId({ ID: orderID })
            .post({ body: actions })
            .execute()

        return result
    } catch (error: any) {
        logger.error(`Bad request: ${error}`)
        return error?.body
    }
}