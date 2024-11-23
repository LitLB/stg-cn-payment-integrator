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
    transactions: [
      {
        timestamp: charge.created_at,
        type: 'Charge',
        amount: {
          currencyCode: charge.currency,
          centAmount: charge.amount,
        },
        state: 'Pending',
      },
    ],
    custom: {
      type: {
        key: 'paymentExtraInfo',
      },
      ...wrapCustomFields(charge)
    },
    
  }
}

const wrapCustomFields = (charge: any) => {
  const cardName = charge?.card?.name ?? null
  const cardLastDigits = charge?.card?.last_digits ?? null
  const installmentTerm = charge?.source?.installment_term?.toString() ?? null
  return {
    fields: {
      ...cardName,
      ...cardLastDigits,
      ...installmentTerm,
    }
  }
}


