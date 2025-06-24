import { omiseConfig } from '../utils/config.utils'
import { logger } from '../utils/logger.utils'
import type { Order } from '@commercetools/platform-sdk'
import Omise from 'omise'
import dayjs from 'dayjs'
import { OMISE_FEE, OMISE_VAT, INSTALLMENT_INTEREST_RATES } from '../constants/payment.constant'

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

export const wrapOmiseCharge = (orderID: string, price: any, payment: any, paymentConfig: any, metadata: any, orderExpiredConfig: any) => {
  const source = payment.source
  const card = payment.token
  const expires_at = orderExpiredConfig && orderExpiredConfig.active ? dayjs().add(orderExpiredConfig.duration, 'minute') : null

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

export const wrapMetaData = async (order: Order, selectedPayment: any) => {
  const { orderNumber, lineItems, custom, totalPrice, customLineItems } = order

  const filteredNames = lineItems
    .filter(item => item.custom?.fields.productType === "main_product")
    .map(item => item.name["en-US"])

  const combinedNames = filteredNames.join(', ');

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
    int: serviceInt,
    intVat: serviceIntVat,
    net: serviceNet 
  } = await calculateNetAmount(servicePrice, selectedPayment)

  const { 
    fee: totalFee,
    int: totalInt,
  } = await calculateNetAmount(totalPriceTHB, selectedPayment)

  const productPrice = diff(totalPriceTHB, servicePrice)
  const productFee = diff(totalFee, serviceFee)
  const productFeeVat = roundTwoDecimal(productFee * OMISE_VAT)
  const productInt = diff(totalInt, serviceInt)
  const productIntVat = roundTwoDecimal(productInt * OMISE_VAT)
  const productNet = roundTwoDecimal(diff(productPrice, (productFee + productFeeVat + productInt + productIntVat)))

  return {
    total_amount: totalPriceTHB,
    product_name: combinedNames,
    journey: custom?.fields.journey,
    TUC_product: productPrice,
    TUC_product_fee: productFee,
    TUC_product_vat: productFeeVat,
    TUC_product_interest: productInt,
    TUC_product_interest_vat: productIntVat,
    TUC_product_net_amount: productNet,
    TUC_service: servicePrice,
    TUC_service_fee: serviceFee,
    TUC_service_vat: serviceFeeVat,
    TUC_service_interest: serviceInt,
    TUC_service_interest_vat: serviceIntVat,
    TUC_service_net_amount: serviceNet,
    sim_type,
    order_id: orderNumber,
    service_operator: custom?.fields.operator
  }
}

const calculateNetAmount = async (price: number, payment: any) => {

  const rateKey = payment.paymentOptionKey !== 'installment' 
    ? payment.paymentOptionKey 
    : payment.additionalData?.sourceType
  const feeRate = OMISE_FEE[rateKey] ?? 0
  const term = payment.additionalData?.installmentTerm ?? 0
  const intRate = INSTALLMENT_INTEREST_RATES[rateKey]?.[term] ?? 0

  const fee = roundTwoDecimal(price * feeRate)
  const feeVat = roundTwoDecimal(fee * OMISE_VAT)
  const int = roundTwoDecimal((price * intRate) * term)
  const intVat = roundTwoDecimal(int * OMISE_VAT)
  const net = roundTwoDecimal(price - (fee + feeVat) - (int + intVat))
  
  return {
    fee,
    feeVat,
    int,
    intVat,
    net
  }
}

const centAmountToTHB = (centAmount: number, digits: number) => {
  return centAmount / Math.pow(10, digits)
}

const roundTwoDecimal = (value: number): number => {
  return Math.round(value * 100) / 100
}