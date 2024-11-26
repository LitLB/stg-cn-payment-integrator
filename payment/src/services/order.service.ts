export const wrapCustomTypeOrder = (version: number, prevCustom: any, body: any) => {
  return {
    version,
    actions: [
      {
        action: 'setCustomType',
        type: {
          typeId: "type",
          key: "cartOrderCustomType"
        },
        fields: wrapCustomFields(prevCustom, body)
      }
    ]
  }
}

export const wrapUpdatePaymentVerified = (version: number, paymentID: string) => {
  return {
    version,
    actions: [
      wrapTransitionState('payment_verified'),
      wrapOrderState('Open'),
      wrapPaymentState('Pending'),
      wrapShipmentState('Pending'),
      wrapPayment(paymentID)
    ]
  }
}

export const wrapUpdatePaymentSuccess = (version: number) => {
  return {
    version,
    actions: [
      wrapTransitionState('payment_success'),
      wrapPaymentState('Paid'),
    ]
  }
}

export const wrapUpdatePaymentFail = (version: number) => {
  return {
    version,
    actions: [
      wrapTransitionState('payment_failed'),
      wrapPaymentState('Failed'),
    ]
  }
}

const wrapTransitionState = (state: string) => {
  return {
    action: 'transitionState',
    state: {
      typeId: 'state',
      key: state
    }
  }
}

const wrapOrderState = (state: string) => {
  return {
    action: 'changeOrderState',
    orderState: state
  }
}

const wrapPaymentState = (state: string) => {
  return {
    action: 'changePaymentState',
    paymentState: state
  }
}

const wrapShipmentState = (state: string) => {
  return {
    action: 'changeShipmentState',
    shipmentState: state
  }
}

const wrapPayment = (paymentID: string) => {
  return {
    action: 'addPayment',
    payment: {
      type: 'payment',
      id: paymentID
    }
  }
}

const wrapCustomFields = (prevCustom: any, body: any) => {
  const journey = prevCustom?.fields?.journey
  const campaignGroup = prevCustom?.fields?.campaignGroup
  return {
    termAndCondition_entryUid: body.entryUid,
    termAndCondition_entryVersion: body.entryVersion,
    termAndCondition_acceptTnC: body.acceptTnC,
    ...{ journey },
    ...{ campaignGroup },
  }
}