// cart/src/services/cart.service.ts

import { TalonOneCouponAdapter } from '../adapters/talon-one-coupon.adapter';
import { createStandardizedError } from '../utils/error.utils';
import { talonOneIntegrationAdapter } from '../adapters/talon-one.adapter';
import { Cart, Order } from '@commercetools/platform-sdk';
import { Coupon, ProcessedCouponEffect } from '../interfaces/coupon.interface';
import { CUSTOMER_SESSION_STATES } from '../interfaces/talon-one.interface';

export class CouponService {
    private talonOneCouponAdapter: TalonOneCouponAdapter;

    constructor() {
        this.talonOneCouponAdapter = new TalonOneCouponAdapter();
    }

    async getCurrentCouponEffects(ctCartId: string): Promise<ProcessedCouponEffect> {
        try {
            const customerSession = await talonOneIntegrationAdapter.getCustomerSessionById(ctCartId);

            if (customerSession.customerSession.state === CUSTOMER_SESSION_STATES.CANCELLED) {
                throw createStandardizedError({
                    statusCode: 400,
                    statusMessage: `Customer Session ID: ${ctCartId} cancelled.`,
                }, 'getCurrentCouponEffects');
            }
            // console.log('customerSession', customerSession);

            const currentProcessedCouponEffects = this.talonOneCouponAdapter.processCouponEffects(customerSession.effects);
            // console.log('currentProcessedCouponEffects', currentProcessedCouponEffects);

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
                profileId: ctCartId,
                ctCartData: ctCartOrOrder,
                couponCodes,
            });
            const updatedCustomerSession = await talonOneIntegrationAdapter.updateCustomerSession(
                ctCartId,
                customerSessionPayload
            );
            const updatedProcessedCouponEffects = this.talonOneCouponAdapter.processCouponEffects(updatedCustomerSession.effects);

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

        const currentCouponEffects = await this.getCurrentCouponEffects(ctCartId);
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
}