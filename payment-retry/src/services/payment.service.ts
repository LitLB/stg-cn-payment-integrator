export const wrapPaymentCustomObject = (container: string, key: string, payment: any, exitingPayments: any) => {
  return {
    container,
    key,
    value: [ 
      ...exitingPayments, {
        paymentOptionContainer: 'paymentOptions',
        paymentOptionKey: payment.key,
        source: payment.source || null,
        token: payment.token || null,
        createdAt: new Date().toISOString(),
      }
    ]
  }
}