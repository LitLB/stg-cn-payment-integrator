import CommercetoolsCustomObjectClient from '../adapters/ct-custom-object-client';
import { logger } from '../utils/logger.utils';
import { HTTP_STATUSES } from '../constants/http.constant';
import { ApiResponse } from '../interfaces/response.interface';
import { createStandardizedError } from '../utils/error.utils';
import { CouponCustomEffect } from '../interfaces/coupon.interface';

export async function validateCouponLimit(applyCouponsQuantity: number): Promise<void | ApiResponse> {

	// Get Config form CT Custom object client
	const couponLimitConfig = await CommercetoolsCustomObjectClient.getCouponLimit()

	console.log({couponLimitConfig, applyCouponsQuantity})

	// Validate coupon limit undefined
	if (couponLimitConfig.limitCoupon === undefined) {
		logger.info(`Config limit coupon error : undefined limit coupon`);
		throw {
			statusCode: HTTP_STATUSES.BAD_REQUEST,
			errorCode: "UNDEFINED_LIMIT_COUPON",
			statusMessage: 'undefined limit coupon',
		};
	}

	// Validate coupon limit < applyCouponQuantity
	if (applyCouponsQuantity > couponLimitConfig.limitCoupon) {
		logger.info(`'Coupon limit ${couponLimitConfig.limitCoupon} error : exceeded limit`);
		throw {
			statusCode: HTTP_STATUSES.BAD_REQUEST,
			errorCode: "EXCEEDED_MAX_APPLIYED_COUPON_CHECKOUT",
			statusMessage: 'coupon limit has changed',
		};
	}

}

export async function validateCouponDiscount(acceptedCoupons: any, lineItems: any): Promise<void | ApiResponse> {

	if (!Array.isArray(acceptedCoupons) || acceptedCoupons.length === 0) return;
	if (!Array.isArray(lineItems) || lineItems.length === 0) return;
	
	//Get Sum Discount Coupon and Discount Type
	const customEffect: CouponCustomEffect[] = Array.isArray(acceptedCoupons) ? acceptedCoupons.map((item) => item.customEffect) : [];
	const totalAmount: number = lineItems.reduce((sum: number, item: any) => {
		return item.totalPrice.centAmount && !isNaN(item.totalPrice.centAmount) ? sum + (item.totalPrice.centAmount) : sum;
	  }, 0);
	const sumDiscount: number = customEffect.reduce((sum: number, coupon: any) => {
		return coupon.discount_price && !isNaN(coupon.discount_price) ? sum + (coupon.discount_price*100) : sum;
	  }, 0);
	const discountTypes: string[] = customEffect.map((coupon: any) => 
		coupon.discount_code && coupon.discount_code.toLowerCase() !== 'null' ? 'discountCode' : 'otherPaymentCode'
	  );

	// Validate Exceeded Discount Coupon
	let isValid: boolean = true;

	if (!discountTypes.includes('discountCode')) {
	  isValid = (sumDiscount) <= totalAmount; // No discountCode: Validate that the sum is not greater than the amount
	} else if (!discountTypes.includes('otherPaymentCode')) { 
	  isValid = (sumDiscount) < totalAmount; // No otherPaymentCode: Validate that the sum is less than the amount
	} else {
	  isValid = (sumDiscount) <= totalAmount; // Both discountCode and otherPaymentCode are included: Validate that the sum is not greater than the amount
	}

	if (!isValid) {
		logger.info(`'Coupon discount error : exceeded discount`);
		throw {
			statusCode: HTTP_STATUSES.BAD_REQUEST,
			errorCode: "EXCEEDED_MAX_APPLIED_COUPON_DISCOUNT",
			statusMessage: 'exceeded coupon discount',
		};
	}

}