import _ from 'lodash';
import { logger } from '../utils/logger.utils';
import CommercetoolsMeOrderClient from '../adapters/me/ct-me-order-client';
import { createStandardizedError } from '../utils/error.utils';
import { talonOneEffectConverter } from '../adapters/talon-one-effect-converter';
import { TalonOneCouponAdapter } from '../adapters/talon-one-coupon.adapter';
import { EXCEPTION_MESSAGES } from '../utils/messages.utils';
import { BlacklistService } from './blacklist.service';
import { CouponService } from './coupon.service';
import {
  retrieveFirstAndLastDigits,
  retrievePhoneNumber,
} from './omise.service';
import {
  getCustomObject,
  createOrUpdateCustomObject,
} from '../services/commercetools.service';
import Joi from 'joi';
import { IPaymentInfo } from '../interfaces/order-additional.interface';
import { ORDER_ADDITIONAL_INFO } from '../constants/ct.constant';
import { PAYMENT_STATES } from '../constants/payment.constant';
import { commercetoolsOrderClient } from '../adapters/ct-order-client';
import { HTTP_STATUSES } from '../constants/http.constant';
import CommercetoolsMeCartClient from '../adapters/me/ct-me-cart-client';
import { Order } from '@commercetools/platform-sdk';
import { talonOneIntegrationAdapter } from '../adapters/talon-one.adapter';

interface ShippingAddress {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  city: string;
  district: string;
  postcode: string;
  subDistrict: string;
}

interface paymentCreditCardNumber {
  firstDigits: string;
  lastDigits: string;
}

interface CnCartOrderBody {
  id?: string;
  journey: string;
  email: string;
  deliveryContactNumber: string;
  deliveryContactName: string;
  paymentTMNAccountNumber?: string;
  paymentCreditCardNumber?: paymentCreditCardNumber;
  googleID?: string;
  ipAddress?: string;
  shippingAddress?: ShippingAddress;
  custom?: any;
}

const retrySchema = Joi.object({
  key: Joi.string().required().messages({
    'string.empty': 'key must be a non-empty string.',
    'any.required': 'key is required.',
  }),
  source: Joi.string().allow('').required().messages({
    'any.required': 'source is required.',
  }),
  token: Joi.string().allow('').required().messages({
    'any.required': 'token is required.',
  }),
});

export class PaymentService {
  private talonOneCouponAdapter: TalonOneCouponAdapter;
  private blacklistService: BlacklistService;
  private couponService: CouponService;
  private talonOneEffectConverter: typeof talonOneEffectConverter;
  constructor() {
    this.talonOneCouponAdapter = new TalonOneCouponAdapter();
    this.talonOneEffectConverter = talonOneEffectConverter;
    this.blacklistService = new BlacklistService();
    this.couponService = new CouponService();
  }

  public wrapPaymentCustomObject = async (
    container: string,
    key: string,
    payment: any,
    exitingPayments: any
  ) => {
    const additionPaymentData = {
      firstDigits: '',
      lastDigits: '',
      phoneNumber: '',
    };

    if (['ccw', 'installment'].includes(payment.key)) {
      const { firstDigits, lastDigits } = await retrieveFirstAndLastDigits(
        payment.token
      );
      additionPaymentData.firstDigits = firstDigits;
      additionPaymentData.lastDigits = lastDigits;
    }

    if (['truemoney'].includes(payment.key)) {
      const phoneNumber = await retrievePhoneNumber(payment.source);
      additionPaymentData.phoneNumber = phoneNumber;
    }

    return {
      container,
      key,
      value: [
        ...exitingPayments,
        {
          paymentOptionContainer: 'paymentOptions',
          paymentOptionKey: payment.key,
          source: payment?.source || null,
          token: payment?.token || null,
          additionPaymentData,
          createdAt: new Date().toISOString(),
        },
      ],
    };
  };

  public buildOrderAdditional = async (
    container: string,
    key: string,
    exitingOrderAdditional: any
  ) => {
    const paymentInfo = [
      ...exitingOrderAdditional.paymentInfo,
      this.buildPaymentInfoRetry(),
    ];

    exitingOrderAdditional.paymentInfo = paymentInfo;

    return {
      container,
      key,
      value: exitingOrderAdditional,
    };
  };

  private validateMandatoryProduct(
    selectedLineItems: any[],
    selectedlineItemWithCampaignBenefits: any[]
  ) {
    const mainProductLineItems = selectedLineItems.filter(
      (selectedLineItem: any) =>
        selectedLineItem?.custom?.fields?.productType === 'main_product'
    );
    for (const mainProductLineItem of mainProductLineItems) {
      const sku = mainProductLineItem.variant.sku;
      const productType = mainProductLineItem?.custom?.fields?.productType;
      const productGroup = mainProductLineItem?.custom?.fields?.productGroup;

      let privilege = mainProductLineItem?.custom?.fields?.privilege;
      privilege = privilege ? JSON.parse(privilege) : null;

      const selectedlineItemWithCampaignBenefit =
        selectedlineItemWithCampaignBenefits.find((item: any) => {
          return (
            item.variant.sku === sku &&
            item.custom.fields.productType === productType &&
            item.custom.fields.productGroup === productGroup
          );
        });

      const { privilege: newPrivilege } = selectedlineItemWithCampaignBenefit;

      if (!_.isEqual(privilege, newPrivilege)) {
        throw new Error('Invalid main product');
      }
    }

    return true;
  }

  private validateSecondaryProduct(selectedLineItems: any[], selectedlineItemWithCampaignBenefits: any[]) {
    const mainProductLineItems = selectedLineItems.filter((selectedLineItem: any) => selectedLineItem?.custom?.fields?.productType === 'main_product')

    let validateObject = mainProductLineItems.reduce((acc: any, mainProductLineItem: any) => {
        const sku = mainProductLineItem.variant.sku
        const productType = mainProductLineItem?.custom?.fields?.productType
        const productGroup = mainProductLineItem?.custom?.fields?.productGroup

        const selectedlineItemWithCampaignBenefit = selectedlineItemWithCampaignBenefits.find((item: any) => {
            return item.variant.sku === sku &&
                item.custom.fields.productType === productType &&
                item.custom.fields.productGroup === productGroup
        })

        const { availableBenefits } = selectedlineItemWithCampaignBenefit
        const groupMap = availableBenefits?.reduce(((acc: any, availableBenefit: any) => {
            const { promotionSetCode, maxReceive, group, benefitType, maxItem } = availableBenefit

            if (!acc?.[promotionSetCode]) {
                acc[promotionSetCode] = {
                    remainingMaxReceive: maxReceive,
                    remainingMaxItem: {}
                }
            }

            acc[promotionSetCode].remainingMaxItem = {
                ...acc[promotionSetCode].remainingMaxItem,
                [benefitType]: {
                    ...acc[promotionSetCode].remainingMaxItem[benefitType],
                    [group]: maxItem
                }
            }

            return acc
        }), {})

        acc[productGroup] = groupMap

        return acc
    }, {});


    const freeGiftLineItems = selectedLineItems.filter((selectedLineItem: any) => selectedLineItem?.custom?.fields?.productType === 'free_gift')

    const addOnLineItems = selectedLineItems.filter((selectedLineItem: any) => selectedLineItem?.custom?.fields?.productType === 'add_on')

    const secondaryLineItems = [...freeGiftLineItems, ...addOnLineItems]

    validateObject = secondaryLineItems.reduce((acc: any, addOnLineItem: any) => {
        const quantity = addOnLineItem.quantity;
        const productGroup = addOnLineItem?.custom?.fields?.productGroup;
        const productType = addOnLineItem?.custom?.fields?.productType;
        const addOnGroup = addOnLineItem?.custom?.fields?.addOnGroup;
        const freeGiftGroup = addOnLineItem?.custom?.fields?.freeGiftGroup;
        let privilege = addOnLineItem?.custom?.fields?.privilege;
        privilege = privilege ? JSON.parse(privilege) : null;

        const productTypeText = productType === 'add_on' ? 'add-on' : 'free gift';

        const benefitGroup = productType === 'add_on' ? addOnGroup : freeGiftGroup;

        if (!privilege) {
            throw new Error(`Invalid ${productTypeText} product`);
        }

        const groupMap = acc[productGroup]

        if (!groupMap) {
            throw new Error(`Invalid ${productTypeText} product`);
        }

        const { promotionSetCode } = privilege
        const limit = groupMap[promotionSetCode]

        if (!limit) {
            throw new Error(`Invalid ${productTypeText} product`);
        }

        const { remainingMaxReceive, remainingMaxItem } = limit

        if (!remainingMaxItem[productType]) {
            throw new Error(`Invalid ${productTypeText} product`);

        }

        acc[productGroup] = {
            ...acc[productGroup],
            [promotionSetCode]: {
                remainingMaxReceive: remainingMaxReceive - quantity,
                remainingMaxItem: {
                    ...remainingMaxItem,
                    [productType]: {
                        ...remainingMaxItem[productType],
                        [benefitGroup]: remainingMaxItem[productType][benefitGroup] - quantity,
                    }
                }
            }
        }
        return acc;
    }, validateObject);

    //! {
    //!     1: {
    //!         xx1234: {
    //!             remainingMaxReceive: 5,
    //!             remainingMaxItem: {
    //!                 addon1: 2,
    //!                 addon2: 2
    //!             }
    //!         }
    //!     }
    //! }
    // Loop through the product groups
    Object.entries(validateObject as Record<string, any>).forEach(([productGroup, groupLimits]) => {
        // Loop through the next level (e.g., xx1234)
        Object.entries(groupLimits as Record<string, any>).forEach(([levelKey, limits]) => {
            const { remainingMaxReceive, remainingMaxItem } = limits;

            // Check the remainingMaxReceive for this level
            if (remainingMaxReceive < 0) {
                throw new Error(`Total add-on reach limit for product group "${productGroup}"`);
            }

            // Check remainingMaxItem for this level
            Object.entries(remainingMaxItem as Record<string, any>).forEach(([benefitType, groupMaxItem]) => {

                const productTypeText = benefitType === 'add_on' ? 'add-on' : 'free gift';

                Object.entries(groupMaxItem as Record<string, number>).forEach(
                    ([group, maxItem]) => {
                        if (maxItem < 0) {
                            throw new Error(
                                `Total ${productTypeText} group "${group}" reach limit for product group "${productGroup}"`
                            );
                            return
                        }
                    }
                )
            });
        });
    });

    return true;
}

  public getCtOrderById = async (
    accessToken: string,
    id: string
  ): Promise<any> => {
    if (!id) {
      throw {
        statusCode: 400,
        statusMessage: 'Order ID is required',
      };
    }
    const orderDetails = await commercetoolsOrderClient.getOrderById(id);

    if (!orderDetails) {
      throw {
        statusCode: 404,
        statusMessage: 'Order not found or has expired',
      };
    }

    return orderDetails;
  };

  private async validateBlacklist(ctOrder: CnCartOrderBody) {
    try {
      const validateFields = (
        fields: string[],
        data: Record<string, any>
      ): string[] => fields.filter((field) => !data?.[field]);

      const missingFields = validateFields(
        ['journey', 'email', 'deliveryContactNumber', 'deliveryContactName'],
        ctOrder
      );

      if (missingFields.length > 0) {
        return {
          status: false,
          statusCode: 400,
          statusMessage: `${missingFields.join(', ')} is require`,
        };
      }

      if (ctOrder.shippingAddress) {
        const missingShippingFields = validateFields(
          [
            'firstName',
            'lastName',
            'phnoe',
            'email',
            'city',
            'postcode',
            'subDistrict',
            'district',
          ],
          ctOrder.shippingAddress
        );

        if (missingShippingFields.length > 0) {
          return {
            status: false,
            statusCode: 400,
            statusMessage: `${missingShippingFields.join(
              ', '
            )} of shippingAddress is require`,
          };
        }
      }

      if (ctOrder.paymentCreditCardNumber) {
        const missingPaymentCreditCardNumberFields = validateFields(
          ['firstDigits', 'lastDigits'],
          ctOrder.paymentCreditCardNumber
        );

        if (missingPaymentCreditCardNumberFields.length > 0) {
          return {
            status: false,
            statusCode: 400,
            statusMessage: `${missingPaymentCreditCardNumberFields.join(
              ', '
            )} of paymentCreditCardNumber is require`,
          };
        }
      }
      const {
        custom: orderCustomField,
        shippingAddress,
        paymentCreditCardNumber,
      } = ctOrder;
      const { firstName, lastName, phone, email } =
        shippingAddress as ShippingAddress;
      const journey = orderCustomField?.fields?.journey;
      const body: any = {
        journey /* Mandarory */,
        paymentCreditCardNumber: paymentCreditCardNumber,
        email: email /* Mandarory */,
        deliveryContactNumber: phone /* Mandarory */,
        deliveryContactName: `${firstName} ${lastName}` /* Mandarory */,
      };
      const response = await this.blacklistService.checkBlacklist(body);
      if (!response?.status) {
        logger.error('Blacklist validation failed');
        throw new Error('Blacklist validation failed');
      }

      logger.info('Blacklist validation passed');
    } catch (e) {
      throw {
        statusCode: 400,
        statusMessage: EXCEPTION_MESSAGES.BAD_REQUEST,
        errorCode: 'BLACKLIST_VALIDATE_FAILED',
      };
    }
  }

  private async validateCampaign(ctOrder: any) {
    try {
      const { lineItems } = ctOrder;
      const lineItemWithCampaignBenefits =
        await talonOneEffectConverter.getCtLineItemWithCampaignBenefits({
          id: ctOrder?.cart.id,
          lineItems,
        });
      // const selectedlineItemWithCampaignBenefits = lineItemWithCampaignBenefits.filter((lineItemWithCampaignBenefit: any) => lineItemWithCampaignBenefit.custom?.fields?.selected)
      // const selectedLineItems = lineItems.filter((lineItem: any) => lineItem.custom?.fields?.selected)
      const selectedlineItemWithCampaignBenefits = lineItemWithCampaignBenefits;
      const selectedLineItems = lineItems;

      this.validateMandatoryProduct(
        selectedLineItems,
        selectedlineItemWithCampaignBenefits
      );
      this.validateSecondaryProduct(
        selectedLineItems,
        selectedlineItemWithCampaignBenefits
      );

      logger.info('Campaign validation passed');
    } catch (error: any) {
      console.log('error', error);

      logger.error('Campaign validation fail : ' + error);
      throw {
        statusCode: 400,
        statusMessage:
          error?.statusMessage ||
          error.message ||
          EXCEPTION_MESSAGES.BAD_REQUEST,
        errorCode: 'CAMPAIGN_VALIDATE_FAILED',
      };
    }
  }

  private async updateCustomObject(id: string, ctOrder: any, payment: any) {
    try {
      const PAYMENT_CONTAINER = 'payment-omise';

      const { error } = retrySchema.validate(payment, { abortEarly: false });

      if (error) {
        logger.error(
          'Update CustomObject fail : ' +
            error.details.map((err) => err.message)
        );
        return {
          statusCode: 400,
          statusMessage: error.details.map((err) => err.message),
        };
      }

      const paymentKey = `${PAYMENT_CONTAINER}-${ctOrder?.cart?.id}`;

      const customObject = await getCustomObject(PAYMENT_CONTAINER, paymentKey);
      const exitingPayments = customObject?.value;
      logger.info(`Get existing payment: ${JSON.stringify(exitingPayments)}`);

      if (!exitingPayments) {
        logger.error(
          'get CustomObject fail : Update payment custom object error'
        );
        return {
          statusCode: 500,
          statusMessage: 'get custom object error',
        };
      }
      const payload = await this.wrapPaymentCustomObject(
        PAYMENT_CONTAINER,
        paymentKey,
        payment,
        exitingPayments
      );

      const result = await createOrUpdateCustomObject(payload);
      if (!result) {
        logger.error(
          'Update CustomObject fail : Update payment custom object error'
        );
        return {
          statusCode: 500,
          statusMessage: 'Update payment custom object error',
        };
      }
      logger.info(`Update payment custom object : ${paymentKey}`);

      return {
        statusCode: 200,
        data: result,
      };
    } catch (error) {
      logger.error(`Bad request: ${JSON.stringify(error)}`);
      throw {
        statusCode: 500,
        statusMessage: `Bad request: ${JSON.stringify(error)}`,
      };
    }
  }

  private async updateOrderAdditional(id: string, ctOrder: any) {
    try {
      const key: string = ctOrder.id;
      const customObject = await getCustomObject(ORDER_ADDITIONAL_INFO, key);
      const exitingOrderAdditional = customObject?.value;
      logger.info(
        `Get Existing OrderAdditional: ${JSON.stringify(exitingOrderAdditional)}`
      );

      const payload = await this.buildOrderAdditional(
        ORDER_ADDITIONAL_INFO,
        key,
        exitingOrderAdditional
      );
      const result = await createOrUpdateCustomObject(payload);
      if (!result) {
        logger.error(
          'Update OrderAdditional fail : Update payment custom object error'
        );
        return {
          statusCode: 500,
          statusMessage: 'Update OrderAdditional custom object error',
        };
      }
      logger.info(`Update OrderAdditional custom object : ${key}`);

      return {
        statusCode: 200,
        data: result,
      };
    } catch (error) {
      logger.error(`Bad request: ${JSON.stringify(error)}`);
      return {
        statusCode: 500,
        statusMessage: `Bad request: ${JSON.stringify(error)}`,
      };
    }
  }

  public testCoupon = async (
    accessToken: any,
    id: string,
    body: any
  ): Promise<any> => {
    const commercetoolsMeCartClient = new CommercetoolsMeCartClient(
      accessToken
    );

    const ctOrder: Order = await this.getCtOrderById(accessToken, id);
    const ctCartId = ctOrder.cart?.id;
    if (!ctCartId) {
      throw new Error('ctCartId invalid');
    }

    console.log('ctOrder.id', ctOrder.id);
    console.log('ctOrder.orderState', ctOrder.orderState);
    console.log(
      'JSON.stringify(ctOrder.customLineItems)',
      JSON.stringify(ctOrder.customLineItems)
    );
    console.log('ctCartId', ctCartId);
    const ctCart = await commercetoolsMeCartClient.getCartById(ctCartId);
    if (!ctCart) {
      throw new Error('ctCart invalid');
    }
    // console.log('ctCart', ctCart);
    // console.log('ctCart.lineItems', ctCart.lineItems);

    // 1) Get Customer Session by CT Cart ID
    const customerSession =
      await talonOneIntegrationAdapter.getCustomerSession(ctCartId);
    const processCouponEffectsV1 =
      this.talonOneCouponAdapter.processCouponEffects(customerSession.effects);
    console.log(
      'processCouponEffectsV1.acceptedCoupons',
      processCouponEffectsV1.acceptedCoupons
    );
    console.log(
      'processCouponEffectsV1.rejectedCoupons',
      processCouponEffectsV1.rejectedCoupons
    );
    const couponCodes = [];
    for (const applyCoupon of processCouponEffectsV1.applyCoupons) {
      couponCodes.push(applyCoupon.code);
    }
    for (const rejectedCoupon of processCouponEffectsV1.rejectedCoupons) {
      couponCodes.push(rejectedCoupon.code);
    }
    console.log('couponCodes', couponCodes);

    // 2) Update Cart Data with ***CouponCodes***
    const customerSessionPayload =
      talonOneIntegrationAdapter.buildCustomerSessionPayload({
        profileId: ctCart.id,
        ctCartData: ctCart,
        couponCodes,
      });
    const updatedCustomerSession =
      await talonOneIntegrationAdapter.updateCustomerSession(
        ctCart.id,
        customerSessionPayload
      );
    const processCouponEffectsV2 =
      this.talonOneCouponAdapter.processCouponEffects(
        updatedCustomerSession.effects
      );
    console.log(
      'processCouponEffectsV2.acceptedCoupons',
      processCouponEffectsV2.acceptedCoupons
    );
    console.log(
      'processCouponEffectsV2.rejectedCoupons',
      processCouponEffectsV2.rejectedCoupons
    );
    if (processCouponEffectsV2.rejectedCoupons.length > 0) {
      throw {
        statusCode: 400,
        rejectedCoupons: processCouponEffectsV2.rejectedCoupons,
      };
    }

    console.log(
      'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee'
    );

    return ctCart;
  };

  public retryPayment = async (
    accessToken: any,
    payload: any,
    id: string,
    partailValidateList: any[] = []
  ): Promise<any> => {
    const defaultValidateList = ['BLACKLIST', 'CAMPAIGN', 'COUPON'];

    try {
      let validateList = defaultValidateList;
      if (partailValidateList.length) {
        validateList = partailValidateList;
      }

      const orderId = id;
      const { payment } = payload;
      const ctOrder = await this.getCtOrderById(accessToken, orderId);
      logger.info(
        `Retry payment order ${id}: ${JSON.stringify({ ctOrder, payment })}`
      );
      if (
        ctOrder?.orderState == 'Open' &&
        ['Failed', 'Pending'].includes(ctOrder?.paymentState) &&
        payment
      ) {
        logger.info(`Start retry payment process: ${id}`);

        //STEP #1 - Update custom object payment omise
        const result = await this.updateCustomObject(id, ctOrder, payment);
        //STEP #1.1 - Update custom object order additional
        await this.updateOrderAdditional(id, ctOrder);

        //STEP #2 - Validate Blacklist
        if (validateList.includes('BLACKLIST')) {
          await this.validateBlacklist(ctOrder);
        }

        //STEP #3 - Validate Campaign & Promotion Set
        if (validateList.includes('CAMPAIGN')) {
          await this.validateCampaign(ctOrder);
        }

        //STEP #4 - Validate Coupon
        if (validateList.includes('COUPON')) {
          await this.validateCoupon(ctOrder);
        }

        logger.info(`End retry payment process: ${id}`);
        if (result.statusCode == 200) {
          return ctOrder;
        } else {
          return null;
        }
      } else {
        logger.error('Status not match');
        return null;
      }
    } catch (e) {
      console.log('error', e);
      logger.error(e);
      throw e;
    }
  };

  public buildPaymentInfoRetry = () => {
    const paymentInfoRetry: IPaymentInfo = {
      tmhAccountNumber: '',
      bankAccount: '',
      bankAccountName: '',
      creditCardNumber: '',
      created: new Date().toISOString(),
      paymentState: PAYMENT_STATES.PENDING,
      chargeId: '',
    };

    return paymentInfoRetry;
  };

  private validateCoupon = async (ctOrder: any): Promise<any> => {
    try {
      const ctCartId = ctOrder.cart?.id;
      if (!ctCartId) {
        throw new Error('ctCartId invalid');
      }

      // 1) Get Customer Session by CT Cart ID
      const customerSession =
        await talonOneIntegrationAdapter.getCustomerSession(ctCartId);
      const processCouponEffectsV1 =
        this.talonOneCouponAdapter.processCouponEffects(
          customerSession.effects
        );
      const couponCodes = [];
      for (const applyCoupon of processCouponEffectsV1.applyCoupons) {
        couponCodes.push(applyCoupon.code);
      }
      for (const rejectedCoupon of processCouponEffectsV1.rejectedCoupons) {
        couponCodes.push(rejectedCoupon.code);
      }

      // 2) Update Cart Data with ***CouponCodes***
      const customerSessionPayload =
        talonOneIntegrationAdapter.buildCustomerSessionPayload({
          profileId: ctCartId,
          ctCartData: ctOrder,
          couponCodes,
        });
      const updatedCustomerSession =
        await talonOneIntegrationAdapter.updateCustomerSession(
          ctCartId,
          customerSessionPayload
        );
      const processCouponEffectsV2 =
        this.talonOneCouponAdapter.processCouponEffects(
          updatedCustomerSession.effects
        );
      if (processCouponEffectsV2.rejectedCoupons.length > 0) {
        throw {
          statusCode: 500,
          statusMessage: `COUPON_VALIDATE_FAILED`,
          rejectedCoupons: processCouponEffectsV2.rejectedCoupons
        };
      }
      logger.info(`Coupon validation passed`);
    } catch (error: any) {
      logger.error('Coupon validation fail : ' + error);
      throw {
        statusCode: 400,
        statusMessage:
          error?.statusMessage ||
          error.message ||
          EXCEPTION_MESSAGES.BAD_REQUEST,
        errorCode: 'COUPON_VALIDATE_FAILED',
      };
    }
  };
}
