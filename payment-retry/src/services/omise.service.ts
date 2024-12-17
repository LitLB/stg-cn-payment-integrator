import { omiseConfig } from '../utils/config.utils'
import { logger } from '../utils/logger.utils'
import Omise from 'omise'

const omise = Omise({
  publicKey: omiseConfig().publicKey,
  secretKey: omiseConfig().secretKey,
})

export const retrieveFirstAndLastDigits = async (token: string) => {
  const data:any = await omise.tokens.retrieve(token)
  return {
    firstDigits: data.card.first_digits,
    lastDigits: data.card.last_digits
  }
}

export const retrievePhoneNumber = async (source: string) => {
  const data = await omise.sources.retrieve(source)
  return data.phone_number
}