import { ApiClient, IntegrationApi } from 'talon_one'
import { logger } from '../utils/logger.utils'
import { talonOneConfig } from '../utils/config.utils'

export const closeCustomerSession = async (sessionID: string) => {
    const client = getTalonOneApiClient()
    return await client.updateCustomerSessionV2(sessionID, wrapCloseSession())
      .catch((error: any) => {
          logger.error(`Close customer session error`, error)
      })
}

const wrapCloseSession = () => {
  return {
    customerSession: {
      state: 'closed'
    },
    responseContent: [ 'customerSession' ]
  }
}

const getTalonOneApiClient = () => {
    const apiClient = new ApiClient()
    apiClient.basePath = talonOneConfig().url

    // @ts-ignore this is a bug in the talon one types
    const apiKeyV1 = apiClient.authentications.api_key_v1
    apiKeyV1.apiKey = talonOneConfig().apiKey
    apiKeyV1.apiKeyPrefix = talonOneConfig().apiKeyPrefix

    return new IntegrationApi(apiClient)
}