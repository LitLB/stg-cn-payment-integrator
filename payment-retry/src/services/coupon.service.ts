// cart/src/services/cart.service.ts

import { TalonOneCouponAdapter } from '../adapters/talon-one-coupon.adapter';
import { createStandardizedError } from '../utils/error.utils';
import { talonOneIntegrationAdapter } from '../adapters/talon-one.adapter';
import { Cart, Order } from '@commercetools/platform-sdk';
import { Coupon, ProcessedCouponEffect } from '../interfaces/coupon.interface';
import { CUSTOMER_SESSION_STATES } from '../interfaces/talon-one.interface';
import { readConfiguration } from '../utils/config.utils';
import CommercetoolsProductClient from '../adapters/ct-product-client';
export class CouponService {
    private talonOneCouponAdapter: TalonOneCouponAdapter;
    private readonly ctProductClient;
    private readonly ctpAddCustomOtherPaymentLineItemPrefix;

    constructor() {
        this.talonOneCouponAdapter = new TalonOneCouponAdapter();
        this.ctProductClient = CommercetoolsProductClient;
        this.ctpAddCustomOtherPaymentLineItemPrefix = readConfiguration().ctpAddCustomOtherPaymentLineItemPrefix as string;
    }

    async getCurrentCouponEffects(ctOrder: any): Promise<ProcessedCouponEffect> {
        try {
            const ctCartId = ctOrder.cart.id
            const customerSession = await talonOneIntegrationAdapter.getCustomerSessionById(ctCartId);

            if (customerSession.customerSession.state === CUSTOMER_SESSION_STATES.CANCELLED) {
                throw createStandardizedError({
                    statusCode: 400,
                    statusMessage: `Customer Session ID: ${ctCartId} cancelled.`,
                }, 'getCurrentCouponEffects');
            }
            const cartInfoForCouponValidation = await this.getCartInfoForCouponValidation(ctOrder)
            const currentProcessedCouponEffects = this.talonOneCouponAdapter.processCouponEffects(customerSession.effects, cartInfoForCouponValidation);
            return currentProcessedCouponEffects;

        } catch (error: any) {
            // console.log('error', error);

            if (error.status && error.message) {
                throw error;
            }

            throw createStandardizedError(error, 'getCurrentCouponEffects');
        }
    }

    async getUpdatedCouponEffects(ctCartId: string, ctCartOrOrder: Cart | Order, couponCodes: string[]): Promise<ProcessedCouponEffect> {
        try {
            const customerSessionPayload = talonOneIntegrationAdapter.buildCustomerSessionPayload({
                ctCartData: ctCartOrOrder,
                couponCodes
            });

            const updatedCustomerSession = await talonOneIntegrationAdapter.updateCustomerSession(
                ctCartId,
                customerSessionPayload
            );

            const cartInfoForCouponValidation = await this.getCartInfoForCouponValidation(ctCartOrOrder)
            const updatedProcessedCouponEffects = this.talonOneCouponAdapter.processCouponEffects(updatedCustomerSession.effects, cartInfoForCouponValidation);

            return updatedProcessedCouponEffects;
        } catch (error: any) {
            // console.log('error', error);

            if (error.status && error.message) {
                throw error;
            }

            throw createStandardizedError(error, 'getUpdatedCouponEffects');
        }
    }

    detectCouponsWithCouponsInfomationAndUpdatedCustomerSession = (
        couponsInfomation: any[], // Current Coupons in Order.
        updated: ProcessedCouponEffect,
    ): Coupon[] => {
        const updatedAcceptedCoupons = updated.iCoupons.coupons.acceptedCoupons;

        const changedCoupons: Coupon[] = [];
        for (const couponInfo of couponsInfomation) {
            for (const updatedAcceptedCoupon of updatedAcceptedCoupons) {
                if (couponInfo.couponCode === updatedAcceptedCoupon.code) {
                    if (couponInfo?.discountPrice !== updatedAcceptedCoupon.customEffect?.discount_price
                        || couponInfo?.discountPercentage !== updatedAcceptedCoupon.customEffect?.discount_percentage
                        || couponInfo?.maximumDiscount !== updatedAcceptedCoupon.customEffect?.maximum_discount
                    ) {
                        changedCoupons.push({ ...updatedAcceptedCoupon, reason: "CouponPriceChange" });
                    }
                }
            }
        }

        return changedCoupons;
    }

    detectCouponPriceChanges = (
        current: ProcessedCouponEffect,
        updated: ProcessedCouponEffect
    ): Coupon[] => {
        const currentAcceptedCoupons = current.iCoupons.coupons.acceptedCoupons;
        const updatedAcceptedCoupons = updated.iCoupons.coupons.acceptedCoupons;

        const changedCoupons: Coupon[] = [];
        for (const currentAcceptedCoupon of currentAcceptedCoupons) {
            for (const updatedAcceptedCoupon of updatedAcceptedCoupons) {
                if (currentAcceptedCoupon.code === updatedAcceptedCoupon.code) {


                    if (currentAcceptedCoupon.customEffect?.discount_price !== updatedAcceptedCoupon.customEffect?.discount_price
                        || currentAcceptedCoupon.customEffect?.discount_percentage !== updatedAcceptedCoupon.customEffect?.discount_percentage
                    ) {
                        changedCoupons.push({ ...updatedAcceptedCoupon, reason: "CouponPriceChange" });
                    }
                }
            }
        }

        return changedCoupons;
    }

    public checkCouponPriceChangeExistsByCtOrder = async (ctOrder: Order): Promise<void> => {
        const ctCartId = ctOrder.cart?.id;
        if (!ctCartId) {
            throw new Error('ctCartId invalid');
        }

        const currentCouponEffects = await this.getCurrentCouponEffects(ctOrder);
        const updatedCouponEffects = await this.getUpdatedCouponEffects(ctCartId, ctOrder, currentCouponEffects.couponCodes);
        const changedCoupons = this.detectCouponPriceChanges(currentCouponEffects, updatedCouponEffects);
        if (changedCoupons.length > 0) {
            throw {
                statusCode: 400,
                errorCode: 'COUPON_VALIDATE_FAILED',
                data: changedCoupons,
            };
        }
    }

    private calculateLineItemOtherPaymentAmount(lineItem: any, customLineItems: any[]) {
        const lineItemId = lineItem.id

        const otherPaymentCustomLineItems =
            customLineItems.filter((item: any) => item.slug.startsWith(`${lineItemId}-${this.ctpAddCustomOtherPaymentLineItemPrefix}`))
        const lineItemOtherPaymentAmount = otherPaymentCustomLineItems.reduce((acc: number, current: any) => {
            return acc + Math.abs(current?.totalPrice?.centAmount)
        }, 0)

        return lineItemOtherPaymentAmount
    }

    private getCartInfoForCouponValidation = async (ctCart: any) => {
        const campaignGroup = ctCart.custom.fields.campaignGroup
        const journey = ctCart.custom.fields.journey

        const lineItems = ctCart.lineItems
        const customLineItems = ctCart.customLineItems


        const totalPriceAfterCampaignDiscount = lineItems.reduce((total: number, lineItem: any) => {
            const otherPaymentAmount = this.calculateLineItemOtherPaymentAmount(lineItem, customLineItems);
            return total + (lineItem.totalPrice.centAmount - otherPaymentAmount)
        }, 0)

        const allSkus = lineItems.map((item: any) => item.variant.sku)
        const { body } = await this.ctProductClient.getProductsBySkus(allSkus, ['categories[*].parent'])
        const products = body.results;
        const productIdToProducts = products.reduce((acc: any, product: any) => {
            acc[product.id] = product
            return acc
        }, [])

        const filterLineItems = lineItems.map((lineItem: any, lineItemIndex: number) => {
            const lineItemId = lineItem.id
            const productType = lineItem.custom.fields.productType
            const sku = lineItem.variant.sku
            const attributes: any = lineItem?.variant?.attributes?.reduce((acc: any, current: any) => {
                const name = current.name
                const value = current.value
                acc[name] = value
                return acc
            }, {})

            const product = productIdToProducts?.[lineItem.productId] || {}
            const parentCategoryName = product?.categories?.[0]?.obj?.parent?.obj?.name || null
            const categoryName = product?.categories?.[0]?.obj?.name || null

            const category = parentCategoryName || categoryName
            return {
                lineItemId,
                index: lineItemIndex,
                productType,
                sku,
                ...(attributes?.series ? { series: attributes?.series } : {}),
                ...(category ? { category: category?.['en-US'] } : {}),
                ...(attributes?.brand_name?.label ? { brand: attributes?.brand_name?.label } : {})
            }
        })
        return {
            campaignGroup,
            journey,
            totalPriceAfterCampaignDiscountInBaht: totalPriceAfterCampaignDiscount / 100,
            lineItems: filterLineItems
        }
    }
}