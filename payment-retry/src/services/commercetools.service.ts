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
        throw {
            value: false,
            statusCode: 500,
            statusMessage: `Get order by ID ${orderID} ${error}`,
          };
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
        throw {
          value: false,
          statusCode: 500,
          statusMessage: `Get custom object by container ${container} and key ${key} ${error}`,
        }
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
        throw {
            value: false,
            statusCode: 500,
            statusMessage: `Create or update custom object ${error}`,
          };
    }
}