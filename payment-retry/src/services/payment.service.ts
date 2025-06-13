import _ from 'lodash';
import { logger } from '../utils/logger.utils';
import { talonOneEffectConverter } from '../adapters/talon-one-effect-converter';
import { TalonOneCouponAdapter } from '../adapters/talon-one-coupon.adapter';
import { EXCEPTION_MESSAGES } from '../utils/messages.utils';
import { BlacklistService } from './blacklist.service';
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
import { Order } from '@commercetools/platform-sdk';
import { CouponService } from './coupon.service';
import CommercetoolsCustomObjectClient from '../adapters/ct-custom-object-client';
import CommercetoolsProductClient from '../adapters/ct-product-client';
import { validateCouponLimit, validateCouponDiscount } from '../validators/coupon.validator';
import { Product, ProductVariant } from "@commercetools/platform-sdk";
import { HTTP_STATUSES } from "../constants/http.constant";
import { readConfiguration } from '../utils/config.utils';
import { createStandardizedError } from '../utils/error.utils';
import { CART_JOURNEYS } from '../constants/cart.constant';

interface ShippingAddress {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  city: string;
  district: string;
  postalCode: string;
  subDistrict: string;
  state: string;
  custom?: any;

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

  constructor() {
    this.talonOneCouponAdapter = new TalonOneCouponAdapter();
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

  private validateSecondaryProduct(
    selectedLineItems: any[],
    selectedlineItemWithCampaignBenefits: any[]
  ) {
    const mainProductLineItems = selectedLineItems.filter(
      (selectedLineItem: any) =>
        selectedLineItem?.custom?.fields?.productType === 'main_product'
    );

    let validateObject = mainProductLineItems.reduce(
      (acc: any, mainProductLineItem: any) => {
        const sku = mainProductLineItem.variant.sku;
        const productType = mainProductLineItem?.custom?.fields?.productType;
        const productGroup = mainProductLineItem?.custom?.fields?.productGroup;

        const selectedlineItemWithCampaignBenefit =
          selectedlineItemWithCampaignBenefits.find((item: any) => {
            return (
              item.variant.sku === sku &&
              item.custom.fields.productType === productType &&
              item.custom.fields.productGroup === productGroup
            );
          });

        const { availableBenefits } = selectedlineItemWithCampaignBenefit;
        const groupMap = availableBenefits?.reduce(
          (acc: any, availableBenefit: any) => {
            const {
              promotionSetCode,
              maxReceive,
              group,
              benefitType,
              maxItem,
            } = availableBenefit;

            if (!acc?.[promotionSetCode]) {
              acc[promotionSetCode] = {
                remainingMaxReceive: maxReceive,
                remainingMaxItem: {},
              };
            }

            acc[promotionSetCode].remainingMaxItem = {
              ...acc[promotionSetCode].remainingMaxItem,
              [benefitType]: {
                ...acc[promotionSetCode].remainingMaxItem[benefitType],
                [group]: maxItem,
              },
            };

            return acc;
          },
          {}
        );

        acc[productGroup] = groupMap;

        return acc;
      },
      {}
    );

    const freeGiftLineItems = selectedLineItems.filter(
      (selectedLineItem: any) =>
        selectedLineItem?.custom?.fields?.productType === 'free_gift'
    );

    const addOnLineItems = selectedLineItems.filter(
      (selectedLineItem: any) =>
        selectedLineItem?.custom?.fields?.productType === 'add_on'
    );

    const secondaryLineItems = [...freeGiftLineItems, ...addOnLineItems];

    validateObject = secondaryLineItems.reduce(
      (acc: any, addOnLineItem: any) => {
        const quantity = addOnLineItem.quantity;
        const productGroup = addOnLineItem?.custom?.fields?.productGroup;
        const productType = addOnLineItem?.custom?.fields?.productType;
        const addOnGroup = addOnLineItem?.custom?.fields?.addOnGroup;
        const freeGiftGroup = addOnLineItem?.custom?.fields?.freeGiftGroup;
        let privilege = addOnLineItem?.custom?.fields?.privilege;
        privilege = privilege ? JSON.parse(privilege) : null;

        const productTypeText =
          productType === 'add_on' ? 'add-on' : 'free gift';

        const benefitGroup =
          productType === 'add_on' ? addOnGroup : freeGiftGroup;

        if (!privilege) {
          throw new Error(`Invalid ${productTypeText} product`);
        }

        const groupMap = acc[productGroup];

        if (!groupMap) {
          throw new Error(`Invalid ${productTypeText} product`);
        }

        const { promotionSetCode } = privilege;
        const limit = groupMap[promotionSetCode];

        if (!limit) {
          throw new Error(`Invalid ${productTypeText} product`);
        }

        const { remainingMaxReceive, remainingMaxItem } = limit;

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
                [benefitGroup]:
                  remainingMaxItem[productType][benefitGroup] - quantity,
              },
            },
          },
        };
        return acc;
      },
      validateObject
    );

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
    Object.entries(validateObject as Record<string, any>).forEach(
      ([productGroup, groupLimits]) => {
        // Loop through the next level (e.g., xx1234)
        Object.entries(groupLimits as Record<string, any>).forEach(
          ([levelKey, limits]) => {
            const { remainingMaxReceive, remainingMaxItem } = limits;

            // Check the remainingMaxReceive for this level
            if (remainingMaxReceive < 0) {
              throw new Error(
                `Total add-on reach limit for product group "${productGroup}"`
              );
            }

            // Check remainingMaxItem for this level
            Object.entries(remainingMaxItem as Record<string, any>).forEach(
              ([benefitType, groupMaxItem]) => {
                const productTypeText =
                  benefitType === 'add_on' ? 'add-on' : 'free gift';

                Object.entries(groupMaxItem as Record<string, number>).forEach(
                  ([group, maxItem]) => {
                    if (maxItem < 0) {
                      throw new Error(
                        `Total ${productTypeText} group "${group}" reach limit for product group "${productGroup}"`
                      );
                      return;
                    }
                  }
                );
              }
            );
          }
        );
      }
    );

    return true;
  }

  public getCtOrderById = async (id: string): Promise<any> => {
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

  private async validateBlacklist(ctOrder: CnCartOrderBody, cartId: any, client: any) {
    try {
      const {
        custom: orderCustomField,
        shippingAddress
      } = ctOrder;

      const { firstName, lastName, phone, email, state, city, postalCode } =
        shippingAddress as ShippingAddress;
      const journey = orderCustomField?.fields?.journey;
      const { googleId, ip } = client || {}

      const paymentTransaction = await CommercetoolsCustomObjectClient.getPaymentTransaction(cartId);
      const paymentTransactions = paymentTransaction?.value || []
      const latestPaymentTransaction = paymentTransactions.at(-1)
      const {
        paymentOptionKey,
        additionPaymentData
      } = latestPaymentTransaction || {}

      const {
        firstDigits,
        lastDigits,
        phoneNumber,
      } = additionPaymentData || {}

      let paymentTMNAccountNumber = null
      let paymentCreditCardNumber = {
        firstDigits: null,
        lastDigits: null
      }

      if (['truemoney'].includes(paymentOptionKey)) {
        paymentTMNAccountNumber = phoneNumber
      }

      if (['ccw', 'installment'].includes(paymentOptionKey)) {
        paymentCreditCardNumber = {
          firstDigits,
          lastDigits
        }
      }

      const body: any =
      {
        journey, /* Mandarory */
        ...(['truemoney'].includes(paymentOptionKey) ? { paymentTMNAccountNumber } : {}),
        ...(['ccw', 'installment'].includes(paymentOptionKey) ? { paymentCreditCardNumber } : {}),
        ...(ip ? { ipAddress: ip } : {}),
        ...(googleId ? { googleID: googleId } : {}),
        shippingAddress: {
          city: state, /* Mandarory */
          district: city, /* Mandarory */
          postcode: postalCode, /* Mandarory */
          subDistrict: shippingAddress ? shippingAddress.custom?.fields?.subDistrict : '' /* Mandarory */
        },
        email: email, /* Mandarory */
        deliveryContactNumber: phone, /* Mandarory */
        deliveryContactName: `${firstName} ${lastName}` /* Mandarory */
      }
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
      const { payment, client } = payload;
      const ctOrder = await this.getCtOrderById(orderId);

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
          await this.validateBlacklist(ctOrder, ctOrder.cart?.id, client);
        }

        //STEP #3 - Validate Campaign & Promotion Set
        if (validateList.includes('CAMPAIGN')) {
          await this.validateCampaign(ctOrder);
        }

        //STEP #4 - Validate Coupon
        if (validateList.includes('COUPON')) {
          await this.validateCouponValidity(ctOrder);
        }

        //STEP #4 - Validate Products Prices
        await this.validateProductPriceChange(ctOrder);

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

  private validateCouponValidity = async (ctOrder: Order): Promise<any> => {
    const ctCartId = ctOrder.cart?.id;
    if (!ctCartId) {
      throw new Error('ctCartId invalid');
    }

    const couponsInfomation =
      (ctOrder.custom?.fields?.couponsInfomation?.obj?.value as any[]) || [];


    await validateCouponLimit(couponsInfomation.length)

    const currentCouponEffects =
      await this.couponService.getCurrentCouponEffects(ctOrder);

    const updatedCouponEffects = await this.couponService.getUpdatedCouponEffects(ctCartId, ctOrder, currentCouponEffects.couponCodes);

    try {
      if (updatedCouponEffects.rejectedCoupons.length > 0) {
        throw {
          statusCode: 500,
          statusMessage: updatedCouponEffects.rejectedCoupons,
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

    const lineItems = (ctOrder?.lineItems as any[]) || [];
    const acceptedCoupons = (updatedCouponEffects?.iCoupons?.coupons?.acceptedCoupons as any[]) || [];
    await validateCouponDiscount(acceptedCoupons, lineItems)

    const changedCoupons =
      this.couponService.detectCouponsWithCouponsInfomationAndUpdatedCustomerSession(
        couponsInfomation,
        updatedCouponEffects
      );

    if (changedCoupons.length > 0) {
      throw {
        statusCode: 400,
        statusMessage: changedCoupons,
        errorCode: 'COUPON_VALIDATE_FAILED',
        data: changedCoupons,
      };
    }

  };

  async validateProductPriceChange(ctOrder: Order) {
    try {
      const lineItems = ctOrder?.lineItems || [];
      const now = new Date();
      if (!lineItems.length) return;
      let priceChange = false;

      for (const lineItem of lineItems) {
          const productType = lineItem.custom?.fields.productType

          // 1. ดึงข้อมูลสินค้าทั้งหมด
          const sku = lineItem?.variant?.sku || ''
          const productResponse = await CommercetoolsProductClient.getProductById(lineItem.productId);
          if (!productResponse) continue

          // 2. customerGroupId by journey
          const journey = this.determineJourney(productResponse, lineItem.custom?.fields?.journey as CART_JOURNEYS, '');
          const customerGroupId = readConfiguration().ctPriceCustomerGroupIdRrp;

          // 3. หา Variant ที่ตรงกับ SKU
          const variant = await this.getVariantBySku(productResponse, sku)
          let validPrice
          if(productType === 'main_product'){
            validPrice = await this.getValidPrice(variant, now, customerGroupId)
          }

          // 4. ตรวจสอบราคา (รองรับ discountedPrice)
          const currentPrice = (validPrice?.value?.centAmount ?? 0);
          const orderValidPrice = await this.getValidPrice(lineItem?.variant, now, customerGroupId);
          const orderPrice = orderValidPrice?.value?.centAmount;

          if (currentPrice !== orderPrice) {
              priceChange = true;
              break;
          }
      }

      if (priceChange) {
          throw {
              statusCode: 400,
              statusMessage: 'product price changed',
              errorCode: 'PRODUCT_PRICE_CHANGED',
          };
      }
    } catch (error: any) {
      
      if (error.statusCode && error.statusMessage) {
          throw error;
      }
      console.log('error :', error)
      throw createStandardizedError(error, 'validateProductPriceChange');
    }
  }

  async getVariantBySku(product: Product, sku: string): Promise<ProductVariant> {
    const variant = CommercetoolsProductClient.findVariantBySku(product, sku);

    if (!variant) {
        throw {
            statusCode: HTTP_STATUSES.NOT_FOUND,
            statusMessage: 'SKU not found in the specified product',
        };
    }
    if (!variant.prices || variant.prices.length === 0) {
        throw {
            statusCode: HTTP_STATUSES.NOT_FOUND,
            statusMessage: 'No prices found for this variant',
        };
    }

    if (!variant.attributes || variant.attributes.length === 0) {
        throw {
            statusCode: HTTP_STATUSES.NOT_FOUND,
            statusMessage: 'No attributes found for this variant',
        };
    }

    return variant
  }

  async getValidPrice(variant: ProductVariant, today: Date, customerGroupId: string) {
    const validPrice = await CommercetoolsProductClient.findValidPrice({
        prices: variant?.prices || [],
        customerGroupId: customerGroupId,
        date: today,
    });

    if (!validPrice) {
        throw {
            statusCode: HTTP_STATUSES.NOT_FOUND,
            statusMessage: 'No valid price found for the specified customer group and date range',
        };
    }

    return validPrice
  }

  private determineJourney(product: Product, journeyDefault: CART_JOURNEYS, payloadJourney?: string): CART_JOURNEYS {
    let journey = journeyDefault;
  
    if (!payloadJourney) {
      const [foundJourney] = CommercetoolsProductClient.findProductJourney(product);
      journey = foundJourney?.key ? foundJourney.key as CART_JOURNEYS : CART_JOURNEYS.SINGLE_PRODUCT;
    } else {
      journey = payloadJourney as CART_JOURNEYS;
    }

    return journey;
  }
}
