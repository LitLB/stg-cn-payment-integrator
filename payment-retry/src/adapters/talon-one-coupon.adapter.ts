// cart/src/adapters/ct-t1.adapter.ts

import { readConfiguration } from '../utils/config.utils';
import { COUPON_CUSTOM_EFFECT } from '../constants/cart.constant';
import { Coupon, CouponCustomEffect, ICoupon, ProcessedCouponEffect } from '../interfaces/coupon.interface';

export class TalonOneCouponAdapter {
    private ctpAddCustomCouponLineItemPrefix: string;
    private ctpTaxCategoryId: string;

    constructor() {
        this.ctpAddCustomCouponLineItemPrefix = readConfiguration().ctpAddCustomCouponLineItemPrefix;
        this.ctpTaxCategoryId = readConfiguration().ctpTaxCategoryId;
    }

    public mapICoupons(acceptedCoupons: Coupon[], rejectedCoupons: Coupon[]): ICoupon {
        return {
            coupons: {
                acceptedCoupons,
                rejectedCoupons,
            },
        };
    }

    /**
     * Merge effect data into an array of coupons.
     *
     * @param coupons - The array of coupons to enhance.
     * @param couponCustomEffectData - Map of coupon code => custom effect details.
     * @returns A new array of coupons with customEffect if available.
     */
    private mergeCouponsWithCustomEffects(
        coupons: Coupon[],
        couponCustomEffectData: { [key: string]: CouponCustomEffect }
    ): Coupon[] {
        return coupons.map(c => {
            const { code } = c;
            const customEffect = couponCustomEffectData[code];
            return customEffect ? { ...c, customEffect } : c;
        });
    }

    private parseCouponCustomEffectPayload(payload: any): CouponCustomEffect | null {
        if (!payload) {
            return null;
        }
        return {
            status: payload.status === 'true',
            discount_price: payload.discount_price ? parseFloat(payload.discount_price) : 0,
            discount_percentage: payload.discount_percentage ? parseFloat(payload.discount_percentage) : 0,
            discount_code: payload.discount_code,
            other_payment_code: payload.other_payment_code,
            name_th: payload.name_th,
            name_en: payload.name_en,
            marketing_name_th: payload.marketing_name_th,
            marketing_name_en: payload.marketing_name_en,
            coupon_short_detail_th: payload.coupon_short_detail_th,
            coupon_short_detail_en: payload.coupon_short_detail_en,
            term_condition_th: payload.term_condition_th,
            term_condition_en: payload.term_condition_en,
            loyalty_group: payload.loyalty_group,
            customer_type: payload.customer_type,
            apply_with_journey: payload.apply_with_journey,
            apply_to_product: payload.apply_to_product,
            apply_to_package: payload.apply_to_package,
            apply_to_series: payload.apply_to_series,
            apply_to_brand: payload.apply_to_brand,
            apply_to_categories: payload.apply_to_categories,
            allow_discount_on_products: payload.allow_discount_on_products,
            minimum_purchase: payload.minimum_purchase,
            maximum_purchase: payload.maximum_purchase,
            maximum_discount: payload.maximum_discount,
            allow_stacking: payload.allow_stacking
        };
    }

    public processCouponEffects(effects: any[]): ProcessedCouponEffect {
        const couponCodes: string[] = [];
        const acceptedCouponCodes: string[] = [];
        const rejectedCouponCodes: string[] = [];
        const acceptedCoupons: Coupon[] = [];
        const rejectedCoupons: Coupon[] = [];
        const customEffects: any[] = [];
        const couponIdToCode: { [key: number]: string } = {};
        const couponIdToEffects: { [key: number]: CouponCustomEffect[] } = {};
        const couponCustomEffectData: { [key: string]: CouponCustomEffect } = {};

        effects.forEach(effect => {
            const { effectType, props, triggeredByCoupon } = effect;

            if (triggeredByCoupon) {
                couponIdToEffects[triggeredByCoupon] = couponIdToEffects[triggeredByCoupon] || [];
                couponIdToEffects[triggeredByCoupon].push(effect);
            }

            switch (effectType) {
                case 'acceptCoupon':
                    couponCodes.push(props.value);
                    acceptedCouponCodes.push(props.value);

                    acceptedCoupons.push({
                        code: props.value,
                    });

                    if (triggeredByCoupon) {
                        couponIdToCode[triggeredByCoupon] = props.value;
                    }
                    break;

                case 'rejectCoupon':
                    couponCodes.push(props.value);
                    rejectedCouponCodes.push(props.value);

                    rejectedCoupons.push({
                        code: props.value,
                        reason: props.rejectionReason,
                    });
                    break;

                case 'customEffect':
                    if (props.name === COUPON_CUSTOM_EFFECT) {
                        const couponCode = triggeredByCoupon ? couponIdToCode[triggeredByCoupon] : undefined;
                        customEffects.push({ couponCode, props });

                        if (couponCode) {
                            const parsedPayload = this.parseCouponCustomEffectPayload(props.payload);

                            couponCustomEffectData[couponCode] = {
                                ...couponCustomEffectData[couponCode],
                                ...parsedPayload,
                            };
                        }
                    }
                    break;

                default:
                    // do nothing

                    break;
            }
        });

        const acceptedCouponsWithCustomEffects = this.mergeCouponsWithCustomEffects(
            acceptedCoupons,
            couponCustomEffectData
        );

        const rejectedCouponsWithCustomEffects = this.mergeCouponsWithCustomEffects(
            rejectedCoupons,
            couponCustomEffectData
        );

        const hasCoupons = couponCodes.length > 0;
        const iCoupons = this.mapICoupons(acceptedCouponsWithCustomEffects, rejectedCouponsWithCustomEffects);

        return {
            hasCoupons,
            iCoupons,
            couponCodes,
            acceptedCouponCodes,
            rejectedCouponCodes,
            acceptedCouponsWithCustomEffects,
            rejectedCouponsWithCustomEffects,
            acceptedCoupons,
            rejectedCoupons,
            customEffects,
            couponIdToCode,
            couponIdToEffects,
        };
    }
}