// cart/src/services/coupon.service.ts

import {
    Cart
} from '@commercetools/platform-sdk';
import { createStandardizedError } from '../utils/error.utils';
import { talonOneIntegrationAdapter } from '../adapters/talon-one.adapter';
import { TalonOneCouponAdapter } from '../adapters/talon-one-coupon.adapter';
import { COUPON_REJECTION_REASONS } from '../interfaces/talon-one.interface';

export class CouponService {
    private talonOneCouponAdapter: TalonOneCouponAdapter;

    constructor() {
        this.talonOneCouponAdapter = new TalonOneCouponAdapter();
    }

    public async autoRemoveInvalidCouponsAndReturnOnce(ctCart: Cart): Promise<any> {
        try {
            // 1) Gather current coupon codes
            const couponEffects = await this.talonOneCouponAdapter.getCouponEffectsByCtCartId(
                ctCart.id,
                ctCart.lineItems
            );
            console.log('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
            // console.log('couponEffects', couponEffects);
            console.log('couponEffects.coupons.rejectedCoupons', couponEffects.coupons.rejectedCoupons);

            if (couponEffects.coupons.rejectedCoupons.length > 0) {

            }

            const currentCouponCodes: string[] =
                couponEffects?.coupons?.acceptedCoupons?.map((c: any) => c.code) ?? [];

            if (currentCouponCodes.length === 0) {
                // No coupons to re-check
                return {
                    permanentlyInvalidRejectedCoupons: [],
                    updatedCart: ctCart,
                };
            }

            // 2) Re-check with Talon.One to see if any have become invalid
            const customerSessionPayload = talonOneIntegrationAdapter.buildCustomerSessionPayload({
                profileId: ctCart.id,
                ctCartData: ctCart,
                couponCodes: currentCouponCodes,
            });
            const updatedSession = await talonOneIntegrationAdapter.updateCustomerSession(
                ctCart.id,
                customerSessionPayload
            );
            console.log('JSON.stringify(updatedSession)', JSON.stringify(updatedSession));

            // 3) Process any effects
            const processedCouponEffects = this.talonOneCouponAdapter.processCouponEffects(
                updatedSession.effects
            );
            console.log('bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb');
            console.log('processedCouponEffects', processedCouponEffects);
            console.log('processedCouponEffects.rejectedCoupons', processedCouponEffects.rejectedCoupons);
            // processedCouponEffects.rejectedCoupons [ { code: 'STG_NINEW_04', reason: 'CouponRejectedByCondition' } ]

            // 3.1) Identify permanently invalid coupons
            const permanentlyInvalid = this.findPermanentlyInvalidCoupons(
                processedCouponEffects
            );
            if (permanentlyInvalid.length === 0) {
                return {
                    permanentlyInvalidRejectedCoupons: [],
                    updatedCart: ctCart,
                };
            }

            return permanentlyInvalid;

        } catch (error: any) {
            throw createStandardizedError(error, 'autoRemoveInvalidCouponsAndReturnOnce');
        }
    }

    private findPermanentlyInvalidCoupons(processedCouponEffects: any) {
        const permanentlyInvalidReasons = [
            COUPON_REJECTION_REASONS.COUPON_EXPIRED,
            COUPON_REJECTION_REASONS.COUPON_LIMIT_REACHED,
            COUPON_REJECTION_REASONS.COUPON_NOT_FOUND,
            COUPON_REJECTION_REASONS.COUPON_REJECTED_BY_CONDITION,
            COUPON_REJECTION_REASONS.PROFILE_LIMIT_REACHED,
        ];
        return (
            processedCouponEffects.rejectedCoupons?.filter((rc: any) =>
                permanentlyInvalidReasons.includes(rc.reason)
            ) || []
        );
    }
}
