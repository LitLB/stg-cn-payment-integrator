export const verifyPayment = (config: any, price: any) => {
  const amount = price.centAmount / Math.pow(10, price.fractionDigits)
  if (config.min && amount < config.min) return false
  if (config.max && amount > config.max) return false
  return config.active
}

export const wrapPayment = (method: string, charge: any, config: any, price: any) => {
  return {
    key: charge.id,
    amountPlanned: {
      currencyCode: price.currencyCode,
      centAmount: price.centAmount,
    },
    paymentMethodInfo: {
      paymentInterface: 'OMISE',
      method: method,
      name: config.name,
    },
    transactions: [ wrapTransaction(charge.created_at, charge.currency, charge.amount, 'Initial') ],
    ...wrapCustomType(charge)
  }
}

export const wrapPaymentSuccess = (version: number, charge: any, createdAt: string) => {
  return {
    version,
    actions: [
      {
        action: 'addTransaction',
        transaction: wrapTransaction(createdAt, charge.currency, charge.amount, 'Success')
      }
    ]
  }
}

export const wrapUpdatePayment = (version: number, charge: any, createdAt: string) => {
  const state = charge.status === 'successful' ? 'Success' : 'Failure'
  return {
    version,
    actions: [
      {
        action: 'addTransaction',
        transaction: wrapTransaction(createdAt, charge.currency, charge.amount, state)
      },
      {
          action: 'setStatusInterfaceText',
          interfaceText: charge.failure_message,
      }
    ]
  }
}

const wrapTransaction = (timestamp: string, currencyCode: string, centAmount: string, state: string) => {
  return {
    timestamp,
    type: 'Charge',
    amount: {
      currencyCode,
      centAmount,
    },
    state,
  }
}

const wrapCustomType = (charge: any) => {
  const cardName = charge?.card?.name
  const cardLastDigits = charge?.card?.last_digits
  const installmentTerm = charge?.source?.installment_term?.toString()
  const promptPayQrCode = charge?.source?.scannable_code?.image?.download_uri
  const expiresAt = charge?.expires_at
  return {
    custom: {
      type: {
        key: 'paymentExtraInfo',
      },
      fields: {
        ...{ cardName },
        ...{ cardLastDigits },
        ...{ installmentTerm },
        ...{ promptPayQrCode },
        ...{ expiresAt }
      }
    }
  }
}