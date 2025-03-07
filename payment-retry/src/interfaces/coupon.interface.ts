// payment-retry/src/interfaces/coupon.interface.ts
export interface ICoupon {
    coupons: {
        acceptedCoupons: Coupon[],
        rejectedCoupons: Coupon[],
    }
}

export interface CouponCustomEffect {
    status: boolean;
    discount_price: number;
    discount_percentage: number;
    discount_code: string;
    other_payment_code: string;
    name_th: string;
    name_en: string;
    marketing_name_th: string;
    marketing_name_en: string;
    coupon_short_detail_th: string;
    coupon_short_detail_en: string;
    term_condition_th: string;
    term_condition_en: string;
    loyalty_group: string[];
    customer_type: string[];
    apply_with_journey: string[];
    apply_to_product: string[];
    apply_to_package: string[];
    apply_to_series: string[];
    apply_to_brand: string[];
    apply_to_categories: string[];
    allow_discount_on_products: boolean;
    minimum_purchase: number;
    maximum_purchase: number;
    maximum_discount: number;
    allow_stacking: boolean;
}

export interface Coupon {
    code: string,
    reason?: string,
    customEffect?: CouponCustomEffect | null;
}

export interface ProcessedCouponEffect {
    hasCoupons: boolean,
    iCoupons: ICoupon;
    couponCodes: string[],
    acceptedCouponCodes: string[],
    rejectedCouponCodes: string[],
    acceptedCoupons: Coupon[];
    rejectedCoupons: Coupon[];
    acceptedCouponsWithCustomEffects: any[];
    rejectedCouponsWithCustomEffects: any[];
    customEffects: any[];
    couponIdToCode: { [key: number]: string };
    couponIdToEffects: { [key: number]: any[] };
}