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
    maximum_discount: number;
    minimum_purchase: number;
    allow_stacking: boolean;
    allowed_campaign_groups: string[];
    loyalty_groups: string[];
    customer_types: string[];
    allowed_products: string[];
    excluded_products: string[];
    allowed_series: string[];
    excluded_series: string[];
    allowed_brands: string[];
    excluded_brands: string[];
    allowed_categories: string[];
    excluded_categories: string[];
    allowed_packages: string[];
    excluded_packages: string[];
    line_item_id: string;
    calculated_discount_price: number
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