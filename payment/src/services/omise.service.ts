import { omiseConfig } from '../utils/config.utils'
import { logger } from '../utils/logger.utils'
import Omise from 'omise'

const omise = Omise({
  publicKey: omiseConfig().publicKey,
  secretKey: omiseConfig().secretKey,
})

export const createCharge = async (payload: any) => {
  logger.info(`Payload creat charge: ${payload}`)
  const charge = await omise.charges.create(payload)
  logger.info(`Charge created: ${charge}`)
  return charge
}

export const wrapOmiseCharge = (orderID: string, price: any, payment: any) => {
  const source = payment.source
  const card = payment.token
  return {
    amount: price,
    currency: price.currencyCode,
    return_uri: `${omiseConfig().merchant_url}/payment?order_id=${orderID}`,
    ...{ source },
    ...{ card }
  }
}
