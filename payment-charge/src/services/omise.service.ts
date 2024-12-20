import { omiseConfig } from '../utils/config.utils'
import { logger } from '../utils/logger.utils'
import Omise from 'omise'
import dayjs from 'dayjs'

const omise = Omise({
  publicKey: omiseConfig().publicKey,
  secretKey: omiseConfig().secretKey,
})

export const createCharge = async (payload: any) => {
  const charge = await omise.charges.create(payload)
  return charge
}

export const retrieveCharge = async (chargeID: any) => {
  const charge = await omise.charges.retrieve(chargeID).catch((error) => {
    logger.error(`Retrieve charge error ${JSON.stringify(error)}`)
    return null
  })
  return charge
}

export const wrapOmiseCharge = (orderID: string, price: any, payment: any, paymentConfig: any) => {
  const source = payment.source
  const card = payment.token
  const expires_at = paymentConfig.key === 'promptpay' ? dayjs().add(paymentConfig.value.expirationTime, 'minute') : null
  return {
    amount: price.centAmount,
    currency: price.currencyCode,
    return_uri: `${omiseConfig().merchant_url}/payment?order_id=${orderID}`,
    ...{ source },
    ...{ card },
    ...{ expires_at }
  }
}
