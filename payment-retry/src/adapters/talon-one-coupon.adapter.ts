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
            maximum_discount: payload.maximum_discount,
            minimum_purchase: payload.minimum_purchase,
            allow_stacking: payload.allow_stacking,
            allowed_campaign_groups: payload.allowed_campaign_groups,
            loyalty_groups: payload.loyalty_groups,
            customer_types: payload.customer_types,
            allowed_products: payload.allowed_products,
            excluded_products: payload.excluded_products,
            allowed_series: payload.allowed_series,
            excluded_series: payload.excluded_series,
            allowed_brands: payload.allowed_brands,
            excluded_brands: payload.excluded_brands,
            allowed_categories: payload.allowed_categories,
            excluded_categories: payload.excluded_categories,
            allowed_packages: payload.allowed_packages,
            excluded_packages: payload.excluded_packages,
            line_item_id: payload.line_item_id,
            calculated_discount_price: payload.calculated_discount_price,
        };
    }

    public processCouponEffects(effects: any[], cartInfoForCouponValidation: any): ProcessedCouponEffect {
        const couponCodes: string[] = [];
        const acceptedCouponCodes: string[] = [];
        const rejectedCouponCodes: string[] = [];
        const acceptedCoupons: Coupon[] = [];
        const rejectedCoupons: Coupon[] = [];
        const customEffects: any[] = [];
        const couponIdToCode: { [key: number]: string } = {};
        const couponIdToEffects: { [key: number]: CouponCustomEffect[] } = {};
        const couponCustomEffectData: { [key: string]: CouponCustomEffect } = {};

        const { validEffects } = this.getValidCouponEffects(effects, cartInfoForCouponValidation)

        validEffects.forEach(effect => {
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

    private getValidCouponEffects(effects: any[], cartInfoForCouponValidation?: any) {
        const isAcceptCouponEffect = (effect: any) => effect.effectType === 'acceptCoupon'
        const isCouponSetDiscount = (effect: any) => effect.effectType === 'setDiscount' && effect.triggeredByCoupon
        const isCouponCustomEffect = (effect: any) => effect.effectType === 'customEffect' && effect.props.name === COUPON_CUSTOM_EFFECT
        const acceptCouponEffects = effects.filter((effect: any) => isAcceptCouponEffect(effect))
        const setDiscountEffects = effects.filter((effect: any) => isCouponSetDiscount(effect))
        const couponCustomEffects = effects.filter((effect: any) => isCouponCustomEffect(effect))
        const otherEffects = effects.filter((effect: any) => !isAcceptCouponEffect(effect) && !isCouponSetDiscount(effect) && !isCouponCustomEffect(effect))

        const invalidCouponIds: any = []
        const mapCouponCodeToLineItemId: any = {}
        const couponAllowStackingValues: any = []
        const { campaignGroup, journey, totalPriceAfterCampaignDiscountInBaht, lineItems, customerType, loyaltyGroup } = cartInfoForCouponValidation

        for (const couponCustomEffect of couponCustomEffects) {
            const { triggeredByCoupon: couponId, props } = couponCustomEffect
            const couponAttribute = props.payload
            // console.log('couponAttribute', couponAttribute)

            const {
                minimum_purchase: minimumPurchase = 0,
                allowed_campaign_groups: allowedCampaignGroups = [],
                allowed_journeys: allowedJourneys = [],
                customer_types: customerTypes = [],
                loyalty_groups: loyaltyGroups = [],
                allow_stacking: allowStacking
            } = couponAttribute || {};

            let {
                allowed_products: allowedProducts = [],
                excluded_products: excludedProducts = [],
                allowed_series: allowedSeries = [],
                excluded_series: excludedSeries = [],
                allowed_brands: allowedBrands = [],
                excluded_brands: excludedBrands = [],
                allowed_categories: allowedCategories = [],
                excluded_categories: excludedCategories = [],
                allowed_packages: allowedPackages = [],
                excluded_packages: excludedPackages = [],
            } = couponAttribute || {};

            if (totalPriceAfterCampaignDiscountInBaht < minimumPurchase) {
                invalidCouponIds.push(couponId)
                continue
            }

            if (!this.checkInAllowedList([campaignGroup], allowedCampaignGroups)) {
                invalidCouponIds.push(couponId)
                continue
            }

            if (!this.checkInAllowedList([journey], allowedJourneys)) {
                invalidCouponIds.push(couponId)
                continue
            }

            if (customerType !== null && !this.checkInAllowedList([customerType], customerTypes)) {
                invalidCouponIds.push(couponId)
                continue
            }

            if (loyaltyGroup !== null && !this.checkInAllowedList([loyaltyGroup], loyaltyGroups)) {
                invalidCouponIds.push(couponId)
                continue
            }

            allowedProducts = allowedProducts.filter((allowedProduct: any) => allowedProduct !== 'null')
            excludedProducts = excludedProducts.filter((excludedProduct: any) => excludedProduct !== 'null')
            allowedSeries = allowedSeries.filter((allowedSerie: any) => allowedSerie !== 'null')
            excludedSeries = excludedSeries.filter((excludedSeries: any) => excludedSeries !== 'null')
            allowedBrands = allowedBrands.filter((allowedBrand: any) => allowedBrand !== 'null')
            excludedBrands = excludedBrands.filter((excludedBrand: any) => excludedBrand !== 'null')
            allowedCategories = allowedCategories.filter((allowedCategory: any) => allowedCategory !== 'null')
            excludedCategories = excludedCategories.filter((excludedCategory: any) => excludedCategory !== 'null')
            allowedPackages = allowedPackages.filter((allowedPackage: any) => allowedPackage !== 'null')
            excludedPackages = excludedPackages.filter((excludedPackage: any) => excludedPackage !== 'null')

            const haveProductConditions = allowedProducts.length
                || excludedProducts.length
                || allowedSeries.length
                || excludedSeries.length
                || allowedBrands.length
                || excludedBrands.length
                || allowedCategories.length
                || excludedCategories.length
                || allowedPackages.length
                || excludedPackages.length
            const havePackageConditions = allowedPackages.length || excludedPackages.length

            const isByProductCoupon = haveProductConditions
            const isByBillCoupon = !isByProductCoupon
            if (isByProductCoupon) {
                const matchedLineItemProduct = lineItems.filter((lineItem: any) => lineItem.productType === 'main_product').find((lineItem: any) => {
                    const {
                        sku,
                        series,
                        category,
                        brand,
                    } = lineItem
                    const isAllowedProduct = this.checkInAllowedList([sku], allowedProducts)
                    const isAllowedSeries = this.checkInAllowedList([series], allowedSeries)
                    const isAllowedCategory = this.checkInAllowedList([category], allowedCategories)
                    const isAllowedBrand = this.checkInAllowedList([brand], allowedBrands)

                    const isNotInExcludedProduct = !this.checkInExcludedList([sku], excludedProducts)
                    const isNotInExcludedSeries = !this.checkInExcludedList([series], excludedSeries)
                    const isNotInExcludedCategory = !this.checkInExcludedList([category], excludedCategories)
                    const isNotInExcludedBrand = !this.checkInExcludedList([brand], excludedBrands)


                    return isAllowedProduct &&
                        isAllowedSeries &&
                        isAllowedCategory &&
                        isAllowedBrand &&
                        isNotInExcludedProduct &&
                        isNotInExcludedSeries &&
                        isNotInExcludedCategory &&
                        isNotInExcludedBrand
                })

                let matchedSomeLineItemPackage = true
                if (havePackageConditions) {
                    matchedSomeLineItemPackage = lineItems.filter((lineItem: any) => !lineItem.productType).some((lineItem: any) => {
                        const {
                            sku
                        } = lineItem
                        const isAllowedPackage = this.checkInAllowedList([sku], allowedPackages)
                        const isNotInExcludedPackage = !this.checkInExcludedList([sku], excludedPackages)
                        return isAllowedPackage &&
                            isNotInExcludedPackage
                    })
                }


                if (matchedLineItemProduct && matchedSomeLineItemPackage) {
                    mapCouponCodeToLineItemId[couponId] = matchedLineItemProduct.lineItemId
                    couponAllowStackingValues.push({
                        couponId,
                        allowStacking
                    })
                } else {
                    invalidCouponIds.push(couponId)
                    continue
                }
            }

            if (isByBillCoupon) {
                let matchedSomeLineItemPackage = true
                if (havePackageConditions) {
                    matchedSomeLineItemPackage = lineItems.filter((lineItem: any) => !lineItem.productType).some((lineItem: any) => {
                        const {
                            sku
                        } = lineItem
                        const isAllowedPackage = this.checkInAllowedList([sku], allowedPackages)
                        const isNotInExcludedPackage = !this.checkInExcludedList([sku], excludedPackages)
                        return isAllowedPackage &&
                            isNotInExcludedPackage
                    })
                }
                if (matchedSomeLineItemPackage) {
                    const matchedLineItemProduct = lineItems.filter((lineItem: any) => lineItem.productType === 'main_product')
                    mapCouponCodeToLineItemId[couponId] = journey === 'device_bundle_existing' ? matchedLineItemProduct.lineItemId : null
                    couponAllowStackingValues.push({
                        couponId,
                        allowStacking
                    })
                } else {
                    invalidCouponIds.push(couponId)
                    continue
                }
            }

        }

        let invalidStackingCouponIds = []
        const allSameAllowStackingValue = couponAllowStackingValues?.every((couponAllowStackingValue: any) => couponAllowStackingValue.allowStacking === couponAllowStackingValues?.[0]?.allowStacking)
        if (!allSameAllowStackingValue) {
            invalidStackingCouponIds = couponAllowStackingValues
                ?.map((couponAllowStackingValue: any) => couponAllowStackingValue.couponId) ?? []
        }
        // ! Step#1 -> check customEffect
        // ! Step#2 -> if invalid then
        // ! Step#3.1 -> remove "acceptCoupon"
        const newAcceptCouponEffects = acceptCouponEffects
            .filter((acceptCouponEffect: any) => !invalidCouponIds.includes(acceptCouponEffect.triggeredByCoupon))
            .filter((acceptCouponEffect: any) => !invalidStackingCouponIds.includes(acceptCouponEffect.triggeredByCoupon))
        // ! Step#3.2 -> remove "setDiscount"
        const newSetDiscountEffects = setDiscountEffects
            .filter((setDiscountEffect: any) => !invalidCouponIds.includes(setDiscountEffect.triggeredByCoupon))
            .filter((setDiscountEffect: any) => !invalidStackingCouponIds.includes(setDiscountEffect.triggeredByCoupon))
            .map((setDiscountEffect: any) => {
                const lineItemId = mapCouponCodeToLineItemId[setDiscountEffect.triggeredByCoupon]
                const couponCustomEffect = couponCustomEffects.find((couponCustomEffect: any) => couponCustomEffect.triggeredByCoupon === setDiscountEffect.triggeredByCoupon)

                const {
                    discount_percentage: discountPercentage = 0,
                    maximum_discount: maximumDiscount = 0
                } = couponCustomEffect?.props?.payload || {}

                const hasPercentageDiscount = discountPercentage > 0;
                const hasMaxCap = maximumDiscount > 0;

                let calculatedDiscountPrice = setDiscountEffect.props.value

                if (hasPercentageDiscount) {
                    const rawDiscount = (totalPriceAfterCampaignDiscountInBaht * discountPercentage) / 100;
                    calculatedDiscountPrice = hasMaxCap ? Math.min(rawDiscount, maximumDiscount) : rawDiscount;
                }
                return {
                    ...setDiscountEffect,
                    props: {
                        ...setDiscountEffect.props,
                        value: calculatedDiscountPrice,
                        ...(lineItemId ? { line_item_id: lineItemId } : {})
                    }
                }
            })
        // ! Step#3.3 -> remove "customEffect"
        const newCouponCustomEffects = couponCustomEffects
            .filter((couponCustomEffect: any) => !invalidCouponIds.includes(couponCustomEffect.triggeredByCoupon))
            .filter((couponCustomEffect: any) => !invalidStackingCouponIds.includes(couponCustomEffect.triggeredByCoupon))
            .map((couponCustomEffect: any) => {
                const lineItemId = mapCouponCodeToLineItemId[couponCustomEffect.triggeredByCoupon]

                const {
                    discount_price: discountPrice = 0,
                    discount_percentage: discountPercentage = 0,
                    maximum_discount: maximumDiscount = 0
                } = couponCustomEffect.props.payload || {}

                const hasPercentageDiscount = discountPercentage > 0;
                const hasMaxCap = maximumDiscount > 0;

                let calculatedDiscountPrice = discountPrice

                if (hasPercentageDiscount) {
                    const rawDiscount = (totalPriceAfterCampaignDiscountInBaht * discountPercentage) / 100;
                    calculatedDiscountPrice = hasMaxCap ? Math.min(rawDiscount, maximumDiscount) : rawDiscount;
                }

                return {
                    ...couponCustomEffect,
                    props: {
                        ...couponCustomEffect.props,
                        payload: {
                            ...couponCustomEffect.props.payload,
                            ...(lineItemId ? { line_item_id: lineItemId } : {}),
                            calculated_discount_price: calculatedDiscountPrice
                        }
                    }
                }
            })
        // ! Step#3.4 -> move from "acceptCoupon" to "rejectCoupon"

        const rejectCouponEffects = acceptCouponEffects.filter((effect: any) => invalidCouponIds.includes(effect.triggeredByCoupon) || invalidStackingCouponIds.includes(effect.triggeredByCoupon))
            .map((effect: any) => {
                return {
                    ...effect,
                    effectType: 'rejectCoupon',
                    props: {
                        ...effect.props,
                        rejectionReason: 'CouponRejectedByCondition',
                        conditionIndex: -1
                    }
                }
            })

        console.log('invalidCouponIds', invalidCouponIds)
        const validEffects = [
            ...otherEffects,
            ...newAcceptCouponEffects,
            ...newSetDiscountEffects,
            ...newCouponCustomEffects,
            ...rejectCouponEffects
        ]
        return {
            validEffects
        }
    }

    private checkInAllowedList(filterList: any[], allowedList: any[]) {
        allowedList = allowedList.filter((v) => v !== 'null')
        if (filterList.length > 0 && allowedList.length > 0) {
            const allowedSet = new Set(allowedList);
            const intersect = filterList.filter(value => {
                const byPassSingleProduct = value === 'single_product' ? 'device_only' : value
                return allowedSet.has(byPassSingleProduct)
            });

            return !!intersect.length
        }

        return true
    }


    private checkInExcludedList(filterList: any[], excludedList: any[]) {
        excludedList = excludedList.filter((v) => v !== 'null')
        if (filterList.length > 0 && excludedList.length > 0) {
            const excludedSet = new Set(excludedList);
            const intersect = filterList.filter(value => excludedSet.has(value));

            return !!intersect.length
        }

        return false
    }
}