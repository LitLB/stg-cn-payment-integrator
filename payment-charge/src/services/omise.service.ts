import { omiseConfig } from '../utils/config.utils'
import { logger } from '../utils/logger.utils'
import type { Order } from '@commercetools/platform-sdk'
import Omise from 'omise'
import dayjs from 'dayjs'
import { OMISE_RATE } from '../constants/payment.constant'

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

export const retrieveSource = async (sourceID: any) => {
  const source: any = await omise.sources.retrieve(sourceID).catch((error) => {
    logger.error(`Retrieve source error ${JSON.stringify(error)}`)
    return null
  })
  return source
}

export const wrapOmiseCharge = (orderID: string, price: any, payment: any, paymentConfig: any, metadata: any) => {
  const source = payment.source
  const card = payment.token
  const expires_at = paymentConfig.key === 'promptpay' ? dayjs().add(paymentConfig.value.expirationTime, 'minute') : null
  return {
    amount: price.centAmount,
    currency: price.currencyCode,
    return_uri: `${omiseConfig().merchant_url}/payment?order_id=${orderID}`,
    metadata,
    ...{ source },
    ...{ card },
    ...{ expires_at }
  }
}

export const wrapMetaData = async (order: Order) => {
  const { id, lineItems, custom, totalPrice, customLineItems } = order

  const simKey = lineItems
  .flatMap(i => i.variant?.attributes ?? [])
  .find(a => a.name === "sim_source_type")?.value?.[0]?.key

  const sim_type = simKey === "e_sim" ? 'eSIM' : simKey === 'physical_sim' ? 'physical' : null

  const toTHB = (cent: number, digits: number) => centAmountToTHB(cent, digits)
  const diff = (a: number, b: number) => roundTwoDecimal(a - b)

  const totalPriceTHB = toTHB(totalPrice.centAmount, totalPrice.fractionDigits)

  const validSlugs = ["advance-payment", "extra-advance-payment"]
  const servicePrice = customLineItems
    .filter(({ slug }) => validSlugs.includes(slug))
    .reduce((sum, item) => sum + toTHB(item.totalPrice.centAmount, item.totalPrice.fractionDigits), 0)

  const { 
    fee: serviceFee,
    feeVat: serviceFeeVat,
    net: serviceNet 
  } = calculateNetAmount(servicePrice)

  const { 
    fee: totalFee,
    feeVat: totalFeeVat,
    net: totalNet 
  } = calculateNetAmount(totalPriceTHB)

  return {
    total_amount: totalPriceTHB,
    product_name: "",
    journey: custom?.fields.journey,
    TUC_product: diff(totalPriceTHB, servicePrice),
    TUC_product_fee: diff(totalFee, serviceFee),
    TUC_product_vat: diff(totalFeeVat, serviceFeeVat),
    TUC_product_interest: 0,
    TUC_product_interest_vat: 0,
    TUC_product_net_amount: diff(totalNet, serviceNet),
    TUC_service: servicePrice,
    TUC_service_fee: serviceFee,
    TUC_service_vat: serviceFeeVat,
    TUC_service_interest: 0,
    TUC_service_interest_vat: 0,
    TUC_service_net_amount: serviceNet,
    sim_type,
    order_id: id,
    service_operator: custom?.fields.operator
  }
}

const calculateNetAmount = (price: number) => {

  const fee = roundTwoDecimal(price * OMISE_RATE.FEE)
  const feeVat = roundTwoDecimal(fee * OMISE_RATE.VAT)
  const net = roundTwoDecimal(price - (fee + feeVat))
  
  return {
    fee,
    feeVat,
    net
  }
}

const centAmountToTHB = (centAmount: number, digits: number) => {
  return centAmount / Math.pow(10, digits)
}

const roundTwoDecimal = (value: number): number => {
  return Math.round(value * 100) / 100
}