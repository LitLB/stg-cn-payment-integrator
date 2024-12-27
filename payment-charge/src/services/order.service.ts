import type { CustomObject, CustomObjectDraft, Cart, Order } from '@commercetools/platform-sdk';
import { ORDER_ADDITIONAL_INFO } from '../constants/ct.constant';
import { PAYMENT_STATES } from '../constants/payment.constant';
import { createOrUpdateCustomObject } from './commercetools.service';
import { IOrderAdditional, IPaymentInfo } from '../interfaces/order-additional.interface';
import Omise from 'omise';
import * as _ from 'lodash';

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
  return {
    termAndCondition_entryUid: body.entryUid,
    termAndCondition_entryVersion: body.entryVersion,
    termAndCondition_entryLanguage: body.entryLanguage,
    termAndCondition_acceptTnC: body.acceptTnC,
    ...prevCustom.fields
  }
}

export const buildOrderAdditionalCharge = (orderAdditional: CustomObject, charge: Omise.Charges.ICharge) => {
  try {
    const chargeId = charge.id;
    const paymentInfo = _.get(orderAdditional, 'value.paymentInfo', []);

    paymentInfo.map((obj: any) => {
      if (_.isEmpty(obj.chargeId) && obj.paymentState === 'Pending') _.set(obj, 'chargeId', chargeId)
    });

    orderAdditional.value.paymentInfo = paymentInfo;
  } catch (err: any) {
    console.error('Error buildOrderAdditionalCharge:', err);
  }

  return orderAdditional;
}

export const buildOrderAdditionalComplete = (orderAdditional: CustomObject, charge: Omise.Charges.ICharge) => {
  try {
    const paymentInfo = _.get(orderAdditional, 'value.paymentInfo', []);
    const paymentState: PAYMENT_STATES = (charge.capture && charge.paid) ? PAYMENT_STATES.PAID : PAYMENT_STATES.FAILED

    paymentInfo.map((obj: any) => {
      if (!_.isEmpty(obj.chargeId) && obj.paymentState === 'Pending' && obj.chargeId === charge.id) {

        let phoneNumber = _.get(charge, 'source.phone_number', '');
        let bank = _.get(charge, 'source.bank', '');
        let buyerName = _.get(charge, 'source.provider_references.buyer_name', '');

        if (_.isEmpty(phoneNumber)) phoneNumber = '';
        if (_.isEmpty(bank)) bank = '';
        if (_.isEmpty(buyerName)) buyerName = '';

        _.set(obj, 'tmhAccountNumber', phoneNumber);
        _.set(obj, 'bankAccount', bank);
        _.set(obj, 'bankAccountName', buyerName);
        _.set(obj, 'creditCardNumber', `${_.get(charge, 'card.first_digits', '')}${_.get(charge, 'card.last_digits', '')}`);
        _.set(obj, 'paymentState', paymentState);
      }
    });

    orderAdditional.value.paymentInfo = paymentInfo;
  } catch (err: any) {
    console.error('Error order additional:', err);
  }

  return orderAdditional;
}

export const createOrderAdditional = async (
  cart: Cart,
  order: Order,
) => {

  const paymentInfo: IPaymentInfo = {
      tmhAccountNumber: '',
      bankAccount: '',
      bankAccountName: '',
      creditCardNumber: '',
      created: new Date().toISOString(),
      paymentState: PAYMENT_STATES.PENDING,
  }

  const orderAdditionalData: IOrderAdditional = {
      orderInfo: { journey: _.get(order, 'custom.fields.journey') },
      paymentInfo: [paymentInfo],
      customerInfo: {
          ipAddress: _.get(cart, 'ipAddress', ''),
          googleID: _.get(cart, 'googleID', '')
      },
  }

  await updateOrderAdditional(order.id, orderAdditionalData);

  return true;
};

export const updateOrderAdditional = async (orderId: string, orderAdditional: IOrderAdditional) => {
  const container = ORDER_ADDITIONAL_INFO;
  const key = orderId;

  try {
    const updatedValue = orderAdditional;

    // Create a new Custom Object Draft with the updated array
    const customObjectDraft: CustomObjectDraft = {
      container,
      key,
      value: updatedValue,
    };

    // Use createOrUpdateCustomObject to overwrite the existing Custom Object
    const updatedObject = await createOrUpdateCustomObject(customObjectDraft);

    return updatedObject;
  } catch (err: any) {
    if (err.statusCode === 404) {
      // Custom Object does not exist, create it with the new transaction in an array
      const customObjectDraft: CustomObjectDraft = {
        container,
        key,
        value: orderAdditional,
      };

      const createdObject = await createOrUpdateCustomObject(customObjectDraft);

      return createdObject;
    } else {
      // Log and rethrow other errors
      console.error('Error adding order additional:', err);
      throw err;
    }
  }
}