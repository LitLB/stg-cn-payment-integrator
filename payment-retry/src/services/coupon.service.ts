// cart/src/services/coupon.service.ts

import { logger } from '../utils/logger.utils';
import { createStandardizedError } from '../utils/error.utils';
import { talonOneIntegrationAdapter } from '../adapters/talon-one.adapter';
import { TalonOneCouponAdapter } from '../adapters/talon-one-coupon.adapter';
import { COUPON_REJECTION_REASONS } from '../interfaces/talon-one.interface';
import { Coupon } from '../interfaces/coupon.interface';

export class CouponService {
    private talonOneCouponAdapter: TalonOneCouponAdapter;

    constructor() {
        this.talonOneCouponAdapter = new TalonOneCouponAdapter();
    }

    public async autoRemoveInvalidCouponsAndReturnOnce(ctOrder: any): Promise<{
        updatedCart: any;
        permanentlyInvalidRejectedCoupons: Coupon[];
    }> {
        try {
            
            // 1) Gather current coupon codes
            const couponEffects = await this.talonOneCouponAdapter.getCouponEffectsByCtCartId(
                ctOrder?.cart?.id,
                ctOrder?.lineItems
            );
            console.log('couponEffects',couponEffects);
            
            const currentCouponCodes: string[] =
                couponEffects?.coupons?.acceptedCoupons?.map((c: any) => c.code) ?? [];

            if (currentCouponCodes.length === 0) {
                // No coupons to re-check
                return {
                    updatedCart: ctOrder,
                    permanentlyInvalidRejectedCoupons: []
                };
            }

            // 2) Re-check with Talon.One to see if any have become invalid
            const customerSessionPayload = talonOneIntegrationAdapter.buildCustomerSessionPayload({
                profileId: ctOrder?.cart?.id,
                ctCartData: ctOrder,
                couponCodes: currentCouponCodes,
            });

            console.log('customerSessionPayload',customerSessionPayload);
            const updatedSession = await talonOneIntegrationAdapter.updateCustomerSession(
                ctOrder?.cart?.id,
                customerSessionPayload
            );

            console.log('updatedSession',updatedSession);

            // 3) Process any effects
            const processedCouponEffects = this.talonOneCouponAdapter.processCouponEffects(
                updatedSession.effects
            );

            console.log('processedCouponEffects',processedCouponEffects);

            // 3.1) Identify permanently invalid coupons
            const permanentlyInvalid = this.findPermanentlyInvalidCoupons(
                processedCouponEffects
            );

            console.log('permanentlyInvalid',permanentlyInvalid);
            
            return {
                updatedCart: ctOrder,
                permanentlyInvalidRejectedCoupons: permanentlyInvalid
            };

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
