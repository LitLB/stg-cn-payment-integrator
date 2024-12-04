import CustomError from '../errors/custom.error';
import envValidators from '../validators/env.validators';
import { getValidateMessages } from '../validators/helpers.validators';

/**
 * Read the configuration env vars
 * (Add yours accordingly)
 *
 * @returns The configuration with the correct env vars
 */
export const readConfiguration = () => {
  const envVars = {
    clientId: process.env.CTP_CLIENT_ID as string,
    clientSecret: process.env.CTP_CLIENT_SECRET as string,
    projectKey: process.env.CTP_PROJECT_KEY as string,
    scope: process.env.CTP_SCOPE,
    region: process.env.CTP_REGION as string,
  };

  const validationErrors = getValidateMessages(envValidators, envVars);

  if (validationErrors.length) {
    throw new CustomError(
      'InvalidEnvironmentVariablesError',
      'Invalid Environment Variables please check your .env file',
      validationErrors
    );
  }

  return envVars;
};

export const ETLConfig = () => {
  return {
    clientUrl: process.env.ETL_CLIENT_URL as string
  }
}

export const omiseConfig = () => {
  return {
    publicKey: process.env.OMISE_PUBLIC_KEY as string,
    secretKey: process.env.OMISE_SECRET_KEY as string,
    merchant_url: process.env.OMISE_MERCHANT_URL as string
  }
}

export const talonOneConfig = () => {
  return {
    url: process.env.TALON_ONE_URL as string,
    apiKey: process.env.TALON_ONE_API_KEY as string,
    apiKeyPrefix: process.env.TALON_ONE_API_KEY_PREFIX as string,
  }
}