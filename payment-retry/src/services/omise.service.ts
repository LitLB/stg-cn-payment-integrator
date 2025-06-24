import { omiseConfig } from '../utils/config.utils'
import { logger } from '../utils/logger.utils'
import Omise from 'omise'

const omise = Omise({
  publicKey: omiseConfig().publicKey,
  secretKey: omiseConfig().secretKey,
})

export const retrieveToken = async (token: string) => {
  const data:any = await omise.tokens.retrieve(token)
  return data.card
}

export const retrieveSource = async (source: string) => {
  return await omise.sources.retrieve(source)
}